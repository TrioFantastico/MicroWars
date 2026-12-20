import Phaser from 'phaser';
import {
  balance,
  secondsToTicks,
  TICK_MS,
  type AbilityStats,
  type BattleResult,
  type ChampionId,
  type FrameUnit,
  type SimEvent,
  type Team,
  type Vec2,
} from '@microwars/shared';
import {
  buttonState,
  cancelAim,
  createTargeting,
  drop,
  expirePending,
  isValidTarget,
  onOwnCast,
  onRejected,
  restoreUsed,
  remainingCharges,
  startAim,
  type AbilityTargeting,
} from '../battle/abilityTargeting';
import type { BattleSource } from '../battle/BattleSource';
import { championLook } from '../battle/championLook';
import { battleSecondsLeft, FrameBuffer } from '../battle/frameBuffer';
import { LocalSimSource } from '../battle/LocalSimSource';
import { meteorEffect, type MeteorEvent } from '../battle/meteorEvent';
import { MeteorView } from '../battle/MeteorView';
import { buildLocalMatchInput } from '../battle/matchInput';
import { squadStartHp, teamSummary } from '../battle/summary';
import { castIntervalMs } from '../battle/castCycle';
import { UnitView } from '../battle/UnitView';
import { panAt, sound } from '../audio/SoundManager';
import { METEOR_DUCK } from '../effects/impactConfig';
import { Shaker } from '../effects/Shaker';
import { CombatFeedback } from '../effects/CombatFeedback';
import { HitEffects } from '../effects/HitEffects';
import { championSprite } from '../sprites/championSprites';
import { INITIAL_FACING } from '../sprites/facing';
import { getSession, isOnline, SceneKey, updateSession } from '../flow/session';
import { afterBattleTarget, type MatchRole } from '../flow/onlinePhase';
import { screenToWorld } from '../iso/projection';
import { currentMatch } from '../net/OnlineMatch';
import { depthFromScreenY, DepthLayer, LAYER_SPAN } from '../iso/depth';
import { groupScreenRadii } from '../placement/groupShape';
import { uiImage } from '../ui/uiImages';
import { displayName } from '../ui/names';
import { SIDE_COLORS, sideOf, type Side } from '../ui/side';
import { Colors, FONT_FAMILY, FontSize, TextColors } from '../ui/theme';
import { BOTTOM_BAR_HEIGHT, PhaseScene } from './PhaseScene';

/** Yerleşimin yakın görünümünden tam görünüme açılma (görsel). */
const OPEN_VIEW_MS = 600;
const OPEN_VIEW_EASE = 'Sine.easeInOut';

/** Sonuç ekranına geçmeden önce bekleme (görsel). */
const END_DELAY_MS = 1500;
/** Yerel motorun tohumu için üst sınır (int32). */
const SEED_RANGE = 0x7fffffff;

/** Alt şerit: solda kendi, sağda rakip slotları (px). */
const SLOT = { width: 104, height: 64, gap: 8, margin: 24, y: 664 } as const;
/**
 * Üst şerit can barları: solda kendi, sağda rakip, ortada sayaç. Rakip barı sağ üstteki ses
 * butonuna değmesin diye sağdan rightMargin kadar içeride biter. Kendi barı soldan, rakibinki
 * sağdan dolar (boşalırken kenara çekilir).
 */
const TOP_HP = { y: 40, height: 16, width: 440, margin: 24, rightMargin: 80, labelY: 15 } as const;
const TIMER_FONT = '44px';
const SLOT_NAME_DY = -14;
const SLOT_COUNT_DY = 12;

/** Meteor: balance.abilities anahtarı; değerler oradan okunur. */
const METEOR_ID = 'meteor';
/** Alt şerit ortasındaki meteor butonu (iki slot grubu arasındaki boşluk, px). */
const METEOR_BUTTON = { width: 112, height: 100, y: 648, nameDy: -16, chargesDy: 18 } as const;
/** Meteor ikonu (px) ve kullanılamazken soluklığı. */
const METEOR_ICON = { size: 48, dy: -14, disabledAlpha: 0.4 } as const;
/** Olay ya da red gelmezse (sim sessizce yok saydı) bekleme bu süre sonra açılır (ağ, oyun değeri değil). */
const ABILITY_PENDING_TIMEOUT_MS = 3000;
const AIM_ALPHA = { fill: 0.25, stroke: 0.9 } as const;
const CANCEL_HINT_ALPHA = 0.92;

interface SideBar {
  counts: Phaser.GameObjects.Text[];
  /** Slot başına başlangıç toplam canı: kapasite x balance canı (dönüşte ilk kare başlangıç değil). */
  startHp: number[];
  hpFill: Phaser.GameObjects.Rectangle;
}

const otherTeam = (team: Team): Team => (team === 0 ? 1 : 0);

/**
 * Meydan savaşı: kaynaktan gelen kareleri tampona alır, bir kare aralığı geriden ara
 * değerleyerek çizer. Kural hesaplamaz; savaşı kaynağın onEnd'i bitirir.
 */
export class BattleScene extends PhaseScene {
  protected readonly heading = '';
  /** Kazanınca Geçiş; kaybedince antrenmanda Sonuç, online'da "Rakip karar veriyor". */
  protected get next(): SceneKey {
    const session = getSession();
    if (isOnline(session)) return afterBattleTarget(this.role()).key;
    return session.battleResult?.winner === session.team ? SceneKey.Transition : SceneKey.Result;
  }

  protected override get nextData(): object | undefined {
    return isOnline(getSession()) ? afterBattleTarget(this.role()).data : undefined;
  }

  private role(): MatchRole {
    const { battleResult, team } = getSession();
    if (!battleResult) return null;
    return battleResult.winner === team ? 'winner' : 'loser';
  }

  private source!: BattleSource;
  private buffer!: FrameBuffer;
  private views = new Map<number, UnitView>();
  private timerText!: Phaser.GameObjects.Text;
  private bars!: Record<Side, SideBar>;
  private forward!: Record<Team, Vec2>;
  private ended = false;
  private meteor: AbilityStats | undefined;
  private targeting!: AbilityTargeting;
  private meteorView?: MeteorView;
  private meteorButton?: {
    bg: Phaser.GameObjects.Rectangle;
    /** Meteor görseli (assets/ui/meteor) ya da yoksa "Meteor" yazısı. */
    name: Phaser.GameObjects.Text | Phaser.GameObjects.Image;
    charges: Phaser.GameObjects.Text;
  };
  private aimGhost?: Phaser.GameObjects.Graphics;
  private feedback!: CombatFeedback;
  private effects!: HitEffects;
  private cancelHint?: Phaser.GameObjects.Container;

  constructor() {
    super(SceneKey.Battle);
  }

  protected durationSeconds(): number {
    return balance.timings.battleMaxSeconds;
  }

  override create(): void {
    this.views = new Map();
    this.ended = false;
    this.meteor = balance.abilities[METEOR_ID];
    // Maça dönülünce bu odada kullanılmış hak geri gelmez.
    const online = isOnline(getSession()) ? currentMatch() : null;
    this.targeting = restoreUsed(
      createTargeting(this.meteor?.charges ?? 0),
      online?.abilityUsed ?? 0,
    );
    super.create();
    this.forward = { 0: this.forwardOf(0), 1: this.forwardOf(1) };
    this.openView();

    this.source = this.createSource();
    this.buffer = new FrameBuffer(this.source.frameIntervalMs);
    this.source.onFrame((f) => this.buffer.pushFrame(f));
    this.source.onEvents((e) => this.buffer.pushEvents(e));
    this.source.onEnd((r) => this.finish(r));
    this.source.onAbilityRejected(() => (this.targeting = onRejected(this.targeting)));
    // Arena ana kamerada, UI ayrı kamerada: sarsıntı yalnız arenayı oynatır.
    const shaker = new Shaker(this);
    this.effects = new HitEffects(
      this,
      shaker,
      (obj) => this.uiCamera.ignore(obj),
      (DepthLayer.effect + 1) * LAYER_SPAN,
    );
    this.feedback = new CombatFeedback({
      effects: this.effects,
      shaker,
      radii: (r) => groupScreenRadii(r, this.arenaView.iso),
      panOf: (p) => this.panOf(p),
      flashUnit: (id) => this.views.get(id)?.flashHit(this.time.now),
      holdFlash: (id, ms) => this.views.get(id)?.holdFlash(this.time.now, ms),
      castUnit: (id) => this.views.get(id)?.castNow(this.time.now),
    });
    this.setupMeteor();
    sound.play('battleStart');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.feedback.end();
      this.source.stop();
    });
    this.source.start();
  }

  /** Yerleşimin yakın görünümünden başlayıp OPEN_VIEW_MS'de tam görünüme açılır. */
  private openView(): void {
    this.applyView(this.placementView());
    const cam = this.cameras.main;
    const { width, height } = this.scale;
    cam.zoomTo(1, OPEN_VIEW_MS, OPEN_VIEW_EASE);
    cam.pan(width / 2, height / 2, OPEN_VIEW_MS, OPEN_VIEW_EASE);
  }

  /** Online'da sunucu kaynağı (tamponlu), antrenmanda yerel sim. */
  private createSource(): BattleSource {
    const session = getSession();
    const online = isOnline(session) ? currentMatch() : null;
    if (online) return online.source;
    return new LocalSimSource(
      balance,
      buildLocalMatchInput({
        seed: Math.floor(Math.random() * SEED_RANGE),
        arenaId: session.arenaId,
        team: session.team,
        squad: session.squad,
        placements: session.placements,
        opponentSquad: session.opponentSquad,
      }),
      session.team,
    );
  }

  /** Sayaç tick'ten; bitince sahneyi değiştirmez. */
  protected override createTimer(x: number, y: number): Phaser.GameObjects.GameObject {
    this.timerText = this.add
      .text(x, y, String(this.durationSeconds()), {
        fontFamily: FONT_FAMILY,
        fontSize: TIMER_FONT,
        fontStyle: 'bold',
        color: TextColors.primary,
      })
      .setOrigin(0.5);
    return this.timerText;
  }

  /** Sayaç üst şeridin ortasında, iki can barının arasında. */
  protected override timerX(): number {
    return this.scale.width / 2;
  }

  /** İleri yok: solda kendi, sağda rakibin slotları; kalan asker ve can oranı. */
  protected override buildBottomBar(): void {
    const session = getSession();
    this.bars = {
      own: this.buildSideBar(session.squad, 'own'),
      enemy: this.buildSideBar(session.opponentSquad, 'enemy'),
    };
    if (this.meteor) this.buildMeteorButton();
  }

  override update(_time: number, delta: number): void {
    const buffer = this.buffer;
    if (!buffer) return;
    buffer.advance(delta);
    const tick = buffer.tick;
    // Kare gelmeden çizim yapılmaz.
    if (tick === null) return;
    const now = this.time.now;

    const events = buffer.takeEvents();
    for (const e of events) this.playEvent(e, now);
    this.feedback.prepare(events, now);
    this.meteorView?.update(tick);
    this.targeting = expirePending(this.targeting, now, ABILITY_PENDING_TIMEOUT_MS);
    this.refreshMeteorButton();
    const units = buffer.sample();
    for (const u of units) {
      const view = this.viewFor(u);
      view.update(u, this.arenaView.toScreen(u), now);
    }
    this.feedback.units(units, (u) => this.arenaView.toScreen(u), now);
    this.feedback.events(events);
    this.timerText.setText(String(battleSecondsLeft(tick, balance.timings.battleMaxSeconds)));
    this.updateBars(units);
  }

  private playEvent(e: SimEvent, now: number): void {
    if (e.type === 'death') this.views.get(e.unitId)?.die(now);
    else if (e.type === 'meteor') this.playMeteor(e);
  }

  /** Kendi meteorun mavi, rakibinki kırmızı; hak kendi 'cast' olayıyla düşer. */
  private playMeteor(e: MeteorEvent): void {
    if (!this.meteorView) return;
    const effect = meteorEffect(e, getSession().team);
    const color = SIDE_COLORS[effect.side].unit;
    const screen = this.arenaView.toScreen(e);
    if (effect.ownCast) {
      this.targeting = onOwnCast(this.targeting);
      if (isOnline(getSession())) currentMatch()?.recordAbilityUsed(this.targeting.used);
    }
    const pan = this.panOf(screen);
    if (effect.kind === 'cast') {
      this.meteorView.cast(effect.key, e.tick, screen, this.meteorRadii(), color);
      // Islık meteor gecikmesine esnetilir: çarpma anında biter.
      sound.play('meteorFall', { pan, durationMs: (this.meteor?.delay ?? 0) * 1000 });
    } else {
      this.meteorView.impact(effect.key, screen, this.meteorRadii(), color);
      const { rx, ry } = this.meteorRadii();
      this.effects.meteorImpact(screen, rx, ry);
      sound.play('meteorImpact', { pan });
    }
  }

  /** Arena noktasının ekrandaki yerine göre sol-sağ dağılım (kamera yakınlaşmasıyla). */
  private panOf(p: Vec2): number {
    const view = this.cameras.main.worldView;
    return panAt(p.x - view.x, view.width);
  }

  private meteorRadii(): { rx: number; ry: number } {
    return groupScreenRadii(this.meteor?.radius ?? 0, this.arenaView.iso);
  }

  /** Efekt katmanı, hedef gölgesi ve sürükleme girdisi (sahne düzeyi pointer olayları). */
  private setupMeteor(): void {
    const meteor = this.meteor;
    if (!meteor) return;
    const hide = (obj: Phaser.GameObjects.GameObject) => this.uiCamera.ignore(obj);
    this.meteorView = new MeteorView(this, hide, secondsToTicks(meteor.delay), {
      ticks: Math.ceil(METEOR_DUCK.leadMs / TICK_MS),
      onSoon: () => sound.duck(METEOR_DUCK.ms, METEOR_DUCK.gain),
    });
    this.aimGhost = this.add
      .graphics()
      .setDepth(depthFromScreenY(this.scale.height, DepthLayer.effect))
      .setVisible(false);
    hide(this.aimGhost);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => this.onDown(p));
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => this.onMove(p));
    this.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => this.onUp(p));
    this.input.on(Phaser.Input.Events.GAME_OUT, () => this.abortAim());
  }

  private onDown(p: Phaser.Input.Pointer): void {
    const button = this.meteorButton?.bg;
    if (!button || this.ended || !button.getBounds().contains(p.x, p.y)) return;
    const next = startAim(this.targeting);
    if (next === this.targeting) return;
    this.targeting = next;
    this.cancelHint?.setVisible(true);
    this.drawAim(p);
    this.refreshMeteorButton();
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (this.targeting.aiming) this.drawAim(p);
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (!this.targeting.aiming) return;
    const { state, result } = drop(
      this.targeting,
      this.pointerWorld(p),
      this.isOverStrip(p),
      this.arenaView.arena,
      this.time.now,
    );
    this.targeting = state;
    this.endAimVisuals();
    if (result.kind === 'cast' && !this.ended) {
      this.source.castAbility(METEOR_ID, result.target.x, result.target.y);
    }
  }

  private abortAim(): void {
    if (!this.targeting.aiming) return;
    this.targeting = cancelAim(this.targeting);
    this.endAimVisuals();
  }

  private endAimVisuals(): void {
    this.aimGhost?.setVisible(false);
    this.cancelHint?.setVisible(false);
    this.refreshMeteorButton();
  }

  /** Hedefte meteor yarıçapında izometrik daire; geçersiz yerde kırmızı. */
  private drawAim(p: Phaser.Input.Pointer): void {
    const g = this.aimGhost;
    if (!g) return;
    const valid = isValidTarget(this.pointerWorld(p), this.isOverStrip(p), this.arenaView.arena);
    const color = valid ? SIDE_COLORS.own.unit : Colors.dropInvalid;
    const { rx, ry } = this.meteorRadii();
    g.clear();
    g.fillStyle(color, AIM_ALPHA.fill);
    g.fillEllipse(p.x, p.y, rx * 2, ry * 2);
    g.lineStyle(2, color, AIM_ALPHA.stroke);
    g.strokeEllipse(p.x, p.y, rx * 2, ry * 2);
    g.setVisible(!this.isOverStrip(p));
  }

  private pointerWorld(p: Phaser.Input.Pointer): Vec2 {
    return screenToWorld(
      { x: p.x, y: p.y },
      getSession().team,
      this.arenaView.arena,
      this.arenaView.iso,
    );
  }

  private isOverStrip(p: Phaser.Input.Pointer): boolean {
    return p.y >= this.scale.height - BOTTOM_BAR_HEIGHT;
  }

  private buildMeteorButton(): void {
    const { width, height } = this.scale;
    const x = width / 2;
    const bg = this.add
      .rectangle(x, METEOR_BUTTON.y, METEOR_BUTTON.width, METEOR_BUTTON.height, Colors.panel)
      .setStrokeStyle(2, Colors.accent);
    const icon = uiImage('meteor');
    const name = icon
      ? this.add
          .image(x, METEOR_BUTTON.y + METEOR_ICON.dy, icon)
          .setDisplaySize(METEOR_ICON.size, METEOR_ICON.size)
      : this.addText(x, METEOR_BUTTON.y + METEOR_BUTTON.nameDy, 'Meteor', FontSize.small);
    const charges = this.addText(x, METEOR_BUTTON.y + METEOR_BUTTON.chargesDy, '', FontSize.small);
    this.meteorButton = { bg, name, charges };
    const hintY = height - BOTTOM_BAR_HEIGHT / 2;
    this.cancelHint = this.add
      .container(0, 0, [
        this.add
          .rectangle(
            0,
            height - BOTTOM_BAR_HEIGHT,
            width,
            BOTTOM_BAR_HEIGHT,
            Colors.background,
            CANCEL_HINT_ALPHA,
          )
          .setOrigin(0),
        this.addText(x, hintY, 'İptal için buraya bırak', FontSize.body),
      ])
      .setVisible(false);
    this.ui.add([bg, name, charges, this.cancelHint]);
    this.refreshMeteorButton();
  }

  private refreshMeteorButton(): void {
    const b = this.meteorButton;
    if (!b) return;
    const state = buttonState(this.targeting);
    const usable = state === 'ready' || state === 'aiming';
    b.bg.setFillStyle(
      state === 'aiming' ? Colors.panelHover : usable ? Colors.panel : Colors.panelDisabled,
    );
    b.bg.setStrokeStyle(2, usable ? Colors.accent : Colors.panelHover);
    const color = usable ? TextColors.primary : TextColors.disabled;
    if (b.name instanceof Phaser.GameObjects.Text) b.name.setColor(color);
    else b.name.setAlpha(usable ? 1 : METEOR_ICON.disabledAlpha);
    b.charges.setColor(color);
    b.charges.setText(
      state === 'pending' ? 'Bekliyor…' : `Hak: ${remainingCharges(this.targeting)}`,
    );
  }

  /** Görünüm birim başına bir kez kurulur, sonra yeniden kullanılır. */
  private viewFor(u: FrameUnit): UnitView {
    let view = this.views.get(u.id);
    if (!view) {
      const radii = groupScreenRadii(balance.battle.unitRadius, this.arenaView.iso);
      const side = sideOf(u.team, getSession().team);
      view = new UnitView(this, {
        radius: radii.rx,
        feet: radii,
        ring: SIDE_COLORS[side].unit,
        look: championLook(u.championId, Object.keys(balance.champions)),
        forward: this.forward[u.team],
        sprite: championSprite(u.championId),
        initialFacing: INITIAL_FACING[side],
        id: u.id,
        castIntervalMs: castIntervalMs(u.championId),
        onCue: (cue) => this.feedback.unitCue(u.id, cue),
      });
      this.uiCamera.ignore(view.container);
      this.views.set(u.id, view);
    }
    return view;
  }

  private updateBars(units: readonly FrameUnit[]): void {
    const team = getSession().team;
    for (const t of [team, otherTeam(team)]) {
      const bar = this.bars[sideOf(t, team)];
      const summary = teamSummary(units, t, bar.startHp);
      bar.counts.forEach((text, slot) => text.setText(String(summary.alive[slot] ?? 0)));
      bar.hpFill.setScale(summary.hpRatio, 1);
    }
  }

  private finish(result: BattleResult): void {
    if (this.ended) return;
    this.ended = true;
    this.feedback.end();
    updateSession({ battleResult: result });
    this.time.delayedCall(END_DELAY_MS, () => this.leave());
  }

  private buildSideBar(squad: readonly ChampionId[], side: Side): SideBar {
    const { width } = this.scale;
    const total = squad.length * SLOT.width + Math.max(0, squad.length - 1) * SLOT.gap;
    const left = side === 'own' ? SLOT.margin : width - SLOT.margin - total;
    const color = SIDE_COLORS[side].unit;
    const counts = squad.map((championId, slot) => {
      const x = left + SLOT.width / 2 + slot * (SLOT.width + SLOT.gap);
      const count = this.addText(x, SLOT.y + SLOT_COUNT_DY, '', FontSize.small);
      this.ui.add([
        this.add
          .rectangle(x, SLOT.y, SLOT.width, SLOT.height, Colors.panel)
          .setStrokeStyle(2, color),
        this.addText(x, SLOT.y + SLOT_NAME_DY, displayName(championId), FontSize.tiny),
        count,
      ]);
      return count;
    });
    return { counts, startHp: squadStartHp(squad, balance.champions), hpFill: this.topHpBar(side) };
  }

  /** Üst şeritte takımın can barı (değer: slot oranlarının ortalaması, teamSummary). */
  private topHpBar(side: Side): Phaser.GameObjects.Rectangle {
    const own = side === 'own';
    const x = own ? TOP_HP.margin : this.scale.width - TOP_HP.rightMargin;
    const originX = own ? 0 : 1;
    const fill = this.add
      .rectangle(x, TOP_HP.y, TOP_HP.width, TOP_HP.height, SIDE_COLORS[side].unit)
      .setOrigin(originX, 0.5);
    this.ui.add([
      this.add
        .rectangle(x, TOP_HP.y, TOP_HP.width, TOP_HP.height, Colors.hpBack)
        .setOrigin(originX, 0.5),
      fill,
      this.addText(x, TOP_HP.labelY, own ? 'Sen' : 'Rakip', FontSize.tiny).setOrigin(originX, 0.5),
    ]);
    return fill;
  }

  /** Takımın rakip tarafa doğru ekran yönü (ileri atılma için). */
  private forwardOf(team: Team): Vec2 {
    const { width, height } = this.arenaView.arena;
    const from = this.arenaView.toScreen({ x: width / 2, y: height / 2 });
    const to = this.arenaView.toScreen({ x: width / 2, y: height / 2 + (team === 0 ? -1 : 1) });
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }

  private addText(x: number, y: number, text: string, size: string): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, text, { fontFamily: FONT_FAMILY, fontSize: size, color: TextColors.primary })
      .setOrigin(0.5);
  }
}
