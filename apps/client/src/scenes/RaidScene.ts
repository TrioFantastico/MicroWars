import Phaser from 'phaser';
import {
  balance,
  type Command,
  type FrameUnit,
  type RaidInput,
  type RaidResult,
  type SimEvent,
  type Vec2,
} from '@microwars/shared';
import { championLook } from '../battle/championLook';
import { battleSecondsLeft, FrameBuffer } from '../battle/frameBuffer';
import { castIntervalMs } from '../battle/castCycle';
import { UnitView } from '../battle/UnitView';
import { getSession, isOnline, SceneKey, updateSession } from '../flow/session';
import { depthFromScreenY, DepthLayer, LAYER_SPAN } from '../iso/depth';
import { groupScreenRadii, groupWorldRadius } from '../placement/groupShape';
import {
  buildLocalRaidInput,
  isValidDrop,
  slotAlive,
  structureAt,
  structureShot,
} from '../raid/raid';
import { currentMatch } from '../net/OnlineMatch';
import { RAID_DEADLINE_LEAD_MS } from '../net/raidSubmit';
import { scheduleDeadline } from '../raid/deadline';
import { floaterText, LootTally } from '../raid/lootTally';
import { panAt, sound } from '../audio/SoundManager';
import { Shaker } from '../effects/Shaker';
import { CombatFeedback } from '../effects/CombatFeedback';
import { HitEffects } from '../effects/HitEffects';
import { RaidSource } from '../raid/RaidSource';
import { attackerSide, nextSpeed, type ReplayView } from '../raid/replay';
import { championSprite } from '../sprites/championSprites';
import { INITIAL_FACING } from '../sprites/facing';
import { Button } from '../ui/Button';
import { displayName } from '../ui/names';
import { ResourceText } from '../ui/ResourceText';
import { uiImage } from '../ui/uiImages';
import { SIDE_COLORS, type Side } from '../ui/side';
import { addTitle } from '../ui/text';
import { Colors, FONT_FAMILY, FontSize, mixColor, TextColors } from '../ui/theme';
import { structureSizeOf } from '../village/StructureView';
import { VillageView } from '../village/VillageView';
import { BOTTOM_BAR_HEIGHT, TOP_BAR_HEIGHT } from './PhaseScene';

/** Sonuç ekranına geçmeden önce bekleme (görsel). */
const END_DELAY_MS = 1500;
/** Yerel motorun tohumu için üst sınır (int32). */
const SEED_RANGE = 0x7fffffff;
/** UI her şeyin üstünde (tek kamera). */
const UI_DEPTH = (DepthLayer.effect + 1) * LAYER_SPAN;
const BAR_ALPHA = 0.85;
const TITLE_Y = 32;
const TIMER_X = 1200;
const HINT = { x: 24, y: 20, lineGap: 24 } as const;
/** Canlı ganimet sayacı (üst çubuk) ve yapının üstünde uçan +sayı. */
const LOOT_TEXT = { x: 960, y: 32 } as const;
const FLOATER = { dy: -40, rise: 40, ms: 900, intervalMs: 400, color: '#ffd24a' } as const;

/** Alt çubuk slot kartları (px). */
const CARD = { width: 120, height: 96, gap: 16, y: 648, nameDy: -22, countDy: 16 } as const;
const CARD_USED_ALPHA = 0.4;
const CARD_SELECTED_STROKE = 4;
/** Sancak hakkı yazısı (alt çubuk solu). */
const ORDERS_TEXT = { x: 150, y: 648 } as const;
/** Hedefteki bayrak (px) ve zemine emirde kısa not. */
const FLAG = { pole: 36, width: 18, height: 12, lineWidth: 2 } as const;
/** Sancak görseli (assets/ui/banner): ekrandaki boyu, tabanı hedefte. */
const BANNER = { size: 44 } as const;
/** Geri Çekil butonu (alt çubuk sağı) ve onay penceresi. */
const RETREAT = { x: 1140, y: 648, width: 200 } as const;
const CONFIRM = {
  width: 560,
  height: 220,
  textDy: -40,
  buttonDy: 50,
  buttonDx: 120,
  buttonWidth: 200,
} as const;
/** Tekrar izleme alt çubuğu: solda hız, sağda Baştan ve Kapat. */
const REPLAY_BAR = {
  speed: { x: 140, width: 200 },
  restart: { x: 1060, width: 140 },
  close: { x: 1205, width: 130 },
} as const;
/** Savunanın tekrarında kendi yapılarına verilen ton (kendi rengi beyazla açılmış). */
const OWN_STRUCTURE_TINT = mixColor(0xffffff, Colors.ownUnit, 0.45);
const GROUND_NOTE = { dy: -52, holdMs: 1400, fadeMs: 400 } as const;
const GHOST_ALPHA = { fill: 0.3, stroke: 0.9 } as const;
const RETURN_MS = 200;
/** Atış efektleri (görsel). */
const TRACER = { width: 2, ms: 160, color: 0xfff2c0 } as const;
const IMPACT = { ms: 300, color: 0xffa040, alpha: 0.6 } as const;

interface Card {
  bg: Phaser.GameObjects.Rectangle;
  count: Phaser.GameObjects.Text;
  x: number;
}

interface Flag {
  marker: Phaser.GameObjects.Graphics | Phaser.GameObjects.Image;
  structureId: string | null;
}

interface Drag {
  slot: number;
  ghost: Phaser.GameObjects.Ellipse;
}

/**
 * Baskın: sim yerelde çalışır (RaidSource), kareler bir aralık geriden ara değerlenerek çizilir.
 * Slot kartı giriş şeridine sürüklenip bırakılır; her slot bir kez. Kural hesaplamaz; baskını
 * kaynağın onEnd'i bitirir. Online'da girdi sunucunun raidStart'ı; bitince kabul edilen komutlar
 * bir kez raidSubmit ile gider (sonuç yollanmaz). Sunucu süresine yetişmek için phaseEndsAt'ten
 * RAID_DEADLINE_LEAD_MS önce, baskın hâlâ sürüyorsa kalan adımlar çizilmeden işletilir.
 */
export class RaidScene extends Phaser.Scene {
  private source!: RaidSource;
  private buffer!: FrameBuffer;
  private raid!: RaidInput;
  private village!: VillageView;
  private views = new Map<number, UnitView>();
  private screenById = new Map<number, Vec2>();
  private cards: Card[] = [];
  private dropped = new Set<number>();
  private drag: Drag | null = null;
  /** Sancak için seçili (sahadaki) slot. */
  private selected: number | null = null;
  private flags = new Map<number, Flag>();
  private alive: number[] = [];
  private ordersText!: Phaser.GameObjects.Text;
  private retreatButton!: Button;
  private confirm: Phaser.GameObjects.Container | null = null;
  private timerText!: Phaser.GameObjects.Text;
  private lootText!: ResourceText;
  private loot = new LootTally();
  private feedback!: CombatFeedback;
  private effects!: HitEffects;
  /** Üst ve alt şerit (tek kamera): sarsıntıda yerinde tutulur. */
  private uiLayer: Phaser.GameObjects.Container | null = null;
  private ended = false;
  private online = false;
  private forward!: Vec2;
  /** Salt izleme kipi (rapordan veya antrenman sonucundan); null: canlı baskın. */
  private replay: ReplayView | null = null;
  /** Saldıran birimlerin bakış açısına göre rengi. */
  private attackers: Side = 'own';

  constructor() {
    super(SceneKey.Raid);
  }

  create(data?: { replay?: ReplayView }): void {
    this.replay = data?.replay ?? null;
    this.attackers = this.replay ? attackerSide(this.replay.viewer) : 'own';
    this.views = new Map();
    this.screenById = new Map();
    this.cards = [];
    this.dropped = new Set();
    this.drag = null;
    this.selected = null;
    this.flags = new Map();
    this.alive = [];
    this.confirm = null;
    this.loot = new LootTally();
    this.ended = false;
    const session = getSession();
    this.online = !this.replay && isOnline(session);
    if (this.replay) {
      this.raid = this.replay.input;
    } else if (this.online) {
      if (!session.raidInput) {
        this.scene.start(SceneKey.Waiting, { reason: 'report' });
        return;
      }
      this.raid = session.raidInput;
    } else {
      const attacker = session.transitionResult;
      if (!attacker) {
        this.scene.start(SceneKey.Result);
        return;
      }
      this.raid = buildLocalRaidInput(Math.floor(Math.random() * SEED_RANGE), attacker, balance);
    }
    this.village = new VillageView(this, this.raid.village, balance.village.entryLane);
    this.forward = this.forwardDir();
    if (this.replay?.viewer === 'defender') {
      for (const s of this.raid.village.structures)
        this.village.structure(s.id)?.setTint(OWN_STRUCTURE_TINT);
    }
    this.uiLayer = null;
    const shaker = new Shaker(this, () => (this.uiLayer ? [this.uiLayer] : []));
    this.feedback = new CombatFeedback({
      effects: (this.effects = new HitEffects(this, shaker, undefined, UI_DEPTH - 1)),
      shaker,
      radii: (r) => groupScreenRadii(r, this.village.iso),
      panOf: (p) => panAt(p.x - this.cameras.main.scrollX, this.scale.width),
      structureBase: (id) => this.village.structure(id)?.base,
      structureArea: (id) => {
        const type = this.village.structure(id)?.type;
        const size = type ? structureSizeOf(type) : { w: 1, h: 1 };
        return size.w * size.h;
      },
      castUnit: (id) => this.views.get(id)?.castNow(this.time.now),
    });
    this.buildUi();

    this.source = new RaidSource(balance, this.raid, undefined, {
      replay: this.replay?.commands,
    });
    if (this.replay) {
      this.source.setSpeed(this.replay.speed ?? 1);
      this.source.onCommands((commands) => this.showReplayCommands(commands));
    }
    this.buffer = new FrameBuffer(this.source.frameIntervalMs);
    this.source.onFrame((f) => this.buffer.pushFrame(f));
    this.source.onEvents((e) => this.buffer.pushEvents(e));
    this.source.onEnd((r) => this.finish(r));
    this.raid.attacker.slots.forEach((s) => s.units.length === 0 && this.dropped.add(s.slot));
    // Tekrarda girdi kapalı: kart sürükleme, sancak ve geri çekilme yok.
    if (!this.replay) this.setupDrag();
    const endsAt = session.phaseEndsAt;
    const cancelDeadline =
      this.online && endsAt
        ? scheduleDeadline(endsAt, Date.now(), RAID_DEADLINE_LEAD_MS, () => this.source.finishNow())
        : undefined;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.feedback.end();
      cancelDeadline?.();
      this.source.stop();
    });
    sound.play('battleStart');
    this.source.start();
  }

  override update(_time: number, delta: number): void {
    const buffer = this.buffer;
    if (!buffer) return;
    buffer.advance(delta);
    const tick = buffer.tick;
    if (tick === null) return;
    const now = this.time.now;
    const events = buffer.takeEvents();
    this.feedback.prepare(events, now);
    const units = buffer.sample();
    for (const u of units) {
      const screen = this.village.toScreen(u);
      this.screenById.set(u.id, screen);
      this.viewFor(u).update(u, screen, now);
    }
    const structures = buffer.structures();
    this.village.update(structures, now);
    for (const e of events) this.playEvent(e, now);
    this.feedback.units(units, (u) => this.screenById.get(u.id) ?? this.village.toScreen(u), now);
    this.feedback.structures(structures);
    this.feedback.events(events);
    this.showLoot(now);
    this.timerText.setText(String(battleSecondsLeft(tick, balance.timings.raidMaxSeconds)));
    this.refreshCards(units);
  }

  private showLoot(now: number): void {
    const { gold, wood } = this.loot.total;
    this.lootText.setText(`Altın ${gold} · Odun ${wood}`);
    for (const f of this.loot.takeFloaters(now, FLOATER.intervalMs)) {
      const base = this.village.structure(f.structureId)?.base;
      if (!base) continue;
      const t = this.resourceText(
        base.x,
        base.y + FLOATER.dy,
        floaterText(f),
        FontSize.small,
        FLOATER.color,
      );
      t.setDepth(depthFromScreenY(base.y, DepthLayer.effect));
      this.tweens.add({
        targets: t,
        y: t.y - FLOATER.rise,
        alpha: 0,
        duration: FLOATER.ms,
        onComplete: () => t.destroy(),
      });
    }
  }

  private playEvent(e: SimEvent, now: number): void {
    if (e.type === 'loot') {
      this.loot.add(e);
      return;
    }
    if (e.type === 'death') {
      this.views.get(e.unitId)?.die(now);
      return;
    }
    if (e.type === 'buildingDestroyed') {
      for (const [slot, flag] of this.flags)
        if (flag.structureId === e.structureId) this.clearFlag(slot);
      return;
    }
    const shot = structureShot(e, (id) => this.village.structure(id)?.type, balance);
    if (!shot) return;
    const target = this.screenById.get(shot.targetId);
    const from = this.village.structure(shot.structureId);
    if (!target || !from) return;
    if (shot.kind === 'tracer') {
      from.playAttack();
      sound.play('arrow');
      // Kule oku da efekt atlasıyla; atlas yoksa eski iz.
      if (!this.effects.projectile('arrow', from.muzzle, target, undefined, 0))
        this.tracer(from.muzzle, target);
    } else {
      const splash = balance.defenses[from.type]?.attack?.splashRadius ?? 0;
      const { rx, ry } = groupScreenRadii(splash, this.village.iso);
      this.burst(target, rx, ry, IMPACT.color, IMPACT.alpha, IMPACT.ms);
    }
  }

  private tracer(from: Vec2, to: Vec2): void {
    const g = this.add.graphics().setDepth(depthFromScreenY(to.y, DepthLayer.effect));
    g.lineStyle(TRACER.width, TRACER.color, 1);
    g.lineBetween(from.x, from.y, to.x, to.y);
    this.tweens.add({ targets: g, alpha: 0, duration: TRACER.ms, onComplete: () => g.destroy() });
  }

  private burst(at: Vec2, rx: number, ry: number, color: number, alpha: number, ms: number): void {
    const e = this.add
      .ellipse(at.x, at.y, rx * 2, ry * 2, color, alpha)
      .setDepth(depthFromScreenY(at.y, DepthLayer.effect));
    this.tweens.add({
      targets: e,
      alpha: 0,
      scale: 1.3,
      duration: ms,
      onComplete: () => e.destroy(),
    });
  }

  private viewFor(u: FrameUnit): UnitView {
    let view = this.views.get(u.id);
    if (!view) {
      const radii = groupScreenRadii(balance.battle.unitRadius, this.village.iso);
      view = new UnitView(this, {
        radius: radii.rx,
        feet: radii,
        ring: SIDE_COLORS[this.attackers].unit,
        look: championLook(u.championId, Object.keys(balance.champions)),
        forward: this.forward,
        sprite: championSprite(u.championId),
        initialFacing: INITIAL_FACING.own,
        id: u.id,
        castIntervalMs: castIntervalMs(u.championId),
        onCue: (cue) => this.feedback.unitCue(u.id, cue),
      });
      this.views.set(u.id, view);
    }
    return view;
  }

  /** Saldırı yönü: köyde x artışı (ekranda sağ üst). */
  private forwardDir(): Vec2 {
    const { width, height } = this.raid.village;
    const a = this.village.toScreen({ x: width / 2, y: height / 2 });
    const b = this.village.toScreen({ x: width / 2 + 1, y: height / 2 });
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  }

  private buildUi(): void {
    const { width, height } = this.scale;
    const ui = this.add.container(0, 0).setDepth(UI_DEPTH);
    this.uiLayer = ui;
    ui.add([
      this.add.rectangle(0, 0, width, TOP_BAR_HEIGHT, Colors.background, BAR_ALPHA).setOrigin(0),
      this.add
        .rectangle(
          0,
          height - BOTTOM_BAR_HEIGHT,
          width,
          BOTTOM_BAR_HEIGHT,
          Colors.background,
          BAR_ALPHA,
        )
        .setOrigin(0),
      addTitle(this, this.replay ? 'Tekrar' : 'Baskın', TITLE_Y),
    ]);
    if (!this.replay) {
      ui.add([
        this.text(
          HINT.x,
          HINT.y,
          'Kartı sol alttaki şeride sürükle',
          FontSize.tiny,
          TextColors.muted,
        ).setOrigin(0, 0.5),
        this.text(
          HINT.x,
          HINT.y + HINT.lineGap,
          'Sahadaki karta dokun, sonra hedefe: sancak',
          FontSize.tiny,
          TextColors.muted,
        ).setOrigin(0, 0.5),
      ]);
    }
    this.timerText = this.text(
      TIMER_X,
      TITLE_Y,
      String(balance.timings.raidMaxSeconds),
      FontSize.heading,
    );
    ui.add(this.timerText);
    this.lootText = this.resourceText(LOOT_TEXT.x, LOOT_TEXT.y, '', FontSize.body);
    ui.add(this.lootText);
    this.ordersText = this.text(ORDERS_TEXT.x, ORDERS_TEXT.y, '', FontSize.body);
    ui.add(this.ordersText);
    this.retreatButton = new Button(
      this,
      RETREAT.x,
      RETREAT.y,
      'Geri Çekil',
      () => this.askRetreat(),
      {
        width: RETREAT.width,
      },
    );
    ui.add(this.retreatButton);
    if (this.replay) {
      this.ordersText.setVisible(false);
      this.retreatButton.setVisible(false);
      this.buildReplayBar(ui);
    }

    const slots = this.raid.attacker.slots;
    const total = slots.length * CARD.width + Math.max(0, slots.length - 1) * CARD.gap;
    const left = (width - total) / 2;
    this.cards = slots.map((s, i) => {
      const x = left + CARD.width / 2 + i * (CARD.width + CARD.gap);
      const bg = this.add
        .rectangle(x, CARD.y, CARD.width, CARD.height, Colors.panel)
        .setStrokeStyle(2, SIDE_COLORS[this.attackers].unit);
      const name = this.text(x, CARD.y + CARD.nameDy, displayName(s.championId), FontSize.small);
      const count = this.text(x, CARD.y + CARD.countDy, String(s.units.length), FontSize.body);
      ui.add([bg, name, count]);
      return { bg, count, x };
    });
  }

  private refreshCards(units: readonly FrameUnit[]): void {
    const alive = slotAlive(this.raid.attacker, this.dropped, units);
    this.alive = alive;
    const ordersLeft = this.source.ordersLeft;
    this.ordersText.setText(`Sancak: ${ordersLeft}`);
    if (this.selected !== null && (ordersLeft <= 0 || !this.canOrder(this.selected))) {
      this.selected = null;
    }
    this.cards.forEach((card, i) => {
      card.count.setText(String(alive[i] ?? 0));
      const slot = this.raid.attacker.slots[i]!.slot;
      if (this.dropped.has(slot) && (alive[i] ?? 0) === 0) this.clearFlag(slot);
      // Tekrarda kart yalnız bilgi: henüz bırakılmamış slot parlak.
      const usable = this.replay
        ? !this.dropped.has(slot)
        : !this.ended && (!this.dropped.has(slot) || (ordersLeft > 0 && this.canOrder(slot)));
      card.bg.setFillStyle(usable ? Colors.panel : Colors.panelDisabled);
      card.bg.setAlpha(usable ? 1 : CARD_USED_ALPHA);
      const selected = this.selected === slot;
      card.bg.setStrokeStyle(
        selected ? CARD_SELECTED_STROKE : 2,
        selected ? Colors.accent : SIDE_COLORS[this.attackers].unit,
      );
    });
  }

  private setupDrag(): void {
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => this.onDown(p));
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => this.onMove(p));
    this.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => this.onUp(p));
    this.input.on(Phaser.Input.Events.GAME_OUT, () => this.cancelDrag());
  }

  /** Sahada canlı birimi olan bırakılmış slot sancak alabilir. */
  private canOrder(slot: number): boolean {
    const i = this.raid.attacker.slots.findIndex((s) => s.slot === slot);
    return this.dropped.has(slot) && (this.alive[i] ?? 0) > 0;
  }

  private onDown(p: Phaser.Input.Pointer): void {
    if (this.drag || this.ended || this.confirm) return;
    const i = this.cards.findIndex((c) => c.bg.getBounds().contains(p.x, p.y));
    if (i < 0) {
      this.onTarget(p);
      return;
    }
    const slot = this.raid.attacker.slots[i]!;
    if (this.dropped.has(slot.slot)) {
      const can = this.source.ordersLeft > 0 && this.canOrder(slot.slot);
      this.selected = can && this.selected !== slot.slot ? slot.slot : null;
      return;
    }
    this.selected = null;
    const r = groupWorldRadius(slot.units.length, balance.battle.unitRadius);
    const { rx, ry } = groupScreenRadii(r, this.village.iso);
    const ghost = this.add.ellipse(p.x, p.y, rx * 2, ry * 2).setDepth(UI_DEPTH + 1);
    this.drag = { slot: slot.slot, ghost };
    this.village.setLaneHighlight(true);
    this.drawGhost(p);
  }

  /** Seçili slot varken yapıya veya zemine dokunuş: sancak emri. Geçersiz emirde hak düşmez. */
  private onTarget(p: Phaser.Input.Pointer): void {
    const slot = this.selected;
    if (slot === null) return;
    if (p.y >= this.scale.height - BOTTOM_BAR_HEIGHT || p.y <= TOP_BAR_HEIGHT) {
      this.selected = null;
      return;
    }
    const point = this.village.toVillage({ x: p.x, y: p.y });
    const structure = structureAt(point, this.buffer.structures(), structureSizeOf);
    const accepted = structure
      ? this.source.order(slot, { kind: 'structure', structureId: structure.id })
      : this.source.order(slot, { kind: 'position', x: point.x, y: point.y });
    if (!accepted) return;
    this.selected = null;
    const at = structure ? this.village.structure(structure.id)?.base : { x: p.x, y: p.y };
    if (at) this.placeFlag(slot, at, structure?.id ?? null);
    if (!structure) this.groundNote({ x: p.x, y: p.y });
  }

  private placeFlag(slot: number, at: Vec2, structureId: string | null): void {
    this.clearFlag(slot);
    const color = SIDE_COLORS[this.attackers].unit;
    const banner = uiImage('banner');
    if (banner) {
      const image = this.add
        .image(at.x, at.y, banner)
        .setOrigin(0.5, 1)
        .setDisplaySize(BANNER.size, BANNER.size)
        .setDepth(depthFromScreenY(at.y, DepthLayer.effect));
      this.flags.set(slot, { marker: image, structureId });
      return;
    }
    const g = this.add.graphics().setDepth(depthFromScreenY(at.y, DepthLayer.effect));
    g.lineStyle(FLAG.lineWidth, Colors.accent, 1);
    g.lineBetween(at.x, at.y, at.x, at.y - FLAG.pole);
    g.fillStyle(color, 1);
    g.fillTriangle(
      at.x,
      at.y - FLAG.pole,
      at.x + FLAG.width,
      at.y - FLAG.pole + FLAG.height / 2,
      at.x,
      at.y - FLAG.pole + FLAG.height,
    );
    this.flags.set(slot, { marker: g, structureId });
  }

  private clearFlag(slot: number): void {
    this.flags.get(slot)?.marker.destroy();
    this.flags.delete(slot);
  }

  /** Zemine emir: birlik oraya yürür, yolda saldırmaz. */
  private groundNote(at: Vec2): void {
    const note = this.text(at.x, at.y + GROUND_NOTE.dy, 'Yolda saldırmaz', FontSize.small);
    note.setDepth(UI_DEPTH);
    this.tweens.add({
      targets: note,
      alpha: 0,
      delay: GROUND_NOTE.holdMs,
      duration: GROUND_NOTE.fadeMs,
      onComplete: () => note.destroy(),
    });
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (this.drag) this.drawGhost(p);
  }

  private onUp(p: Phaser.Input.Pointer): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    this.village.setLaneHighlight(false);
    const point = this.village.toVillage({ x: p.x, y: p.y });
    if (!this.ended && this.isValid(p) && this.source.drop(drag.slot, point.x, point.y)) {
      this.dropped.add(drag.slot);
      sound.play('place');
      drag.ghost.destroy();
      return;
    }
    this.returnGhost(drag);
  }

  private cancelDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    this.village.setLaneHighlight(false);
    this.returnGhost(drag);
  }

  /** Geçersiz bırakma: hayalet karta geri kayar. */
  private returnGhost(drag: Drag): void {
    const card = this.cards[this.raid.attacker.slots.findIndex((s) => s.slot === drag.slot)];
    this.tweens.add({
      targets: drag.ghost,
      x: card?.x ?? drag.ghost.x,
      y: CARD.y,
      alpha: 0,
      duration: RETURN_MS,
      onComplete: () => drag.ghost.destroy(),
    });
  }

  private isValid(p: Phaser.Input.Pointer): boolean {
    const overBar = p.y >= this.scale.height - BOTTOM_BAR_HEIGHT;
    const point = this.village.toVillage({ x: p.x, y: p.y });
    return isValidDrop(point, balance.village.entryLane, this.raid.village, overBar);
  }

  private drawGhost(p: Phaser.Input.Pointer): void {
    const ghost = this.drag?.ghost;
    if (!ghost) return;
    const color = this.isValid(p) ? Colors.dropValid : Colors.dropInvalid;
    ghost.setPosition(p.x, p.y);
    ghost.setFillStyle(color, GHOST_ALPHA.fill);
    ghost.setStrokeStyle(2, color, GHOST_ALPHA.stroke);
  }

  /** Onay penceresi: Evet → raidRetreat (ganimet korunur), Hayır → kapanır. */
  private askRetreat(): void {
    if (this.ended || this.confirm) return;
    this.cancelDrag();
    this.selected = null;
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2;
    const box = this.add
      .rectangle(cx, cy, CONFIRM.width, CONFIRM.height, Colors.panel)
      .setStrokeStyle(2, Colors.accent);
    const label = this.text(
      cx,
      cy + CONFIRM.textDy,
      'Geri çekilsin mi?\nO ana kadarki ganimet korunur.',
      FontSize.body,
    ).setAlign('center');
    const yes = new Button(
      this,
      cx - CONFIRM.buttonDx,
      cy + CONFIRM.buttonDy,
      'Evet',
      () => {
        this.closeConfirm();
        if (this.source.retreat()) this.retreatButton.setEnabled(false);
      },
      { width: CONFIRM.buttonWidth },
    );
    const no = new Button(
      this,
      cx + CONFIRM.buttonDx,
      cy + CONFIRM.buttonDy,
      'Hayır',
      () => this.closeConfirm(),
      { width: CONFIRM.buttonWidth },
    );
    this.confirm = this.add.container(0, 0, [box, label, yes, no]).setDepth(UI_DEPTH + 2);
  }

  private closeConfirm(): void {
    const confirm = this.confirm;
    this.confirm = null;
    // Aynı dokunuşun pointerup'ı biterken yok edilmesin.
    this.time.delayedCall(0, () => confirm?.destroy());
  }

  private finish(result: RaidResult): void {
    if (this.ended) return;
    this.ended = true;
    this.feedback.end();
    this.cancelDrag();
    this.closeConfirm();
    this.retreatButton.setEnabled(false);
    // Kesin ganimet canlı sayaç değil, sonuçtur.
    const { gold, wood } = result.loot;
    this.lootText.setText(`Altın ${Math.floor(gold)} · Odun ${Math.floor(wood)}`);
    // Tekrar hiçbir şey göndermez, oturumu değiştirmez; Baştan veya Kapat beklenir.
    if (this.replay) return;
    if (this.online) {
      // Sekme arkadayken de hemen gider; sonucu sunucu hesaplar, sahneyi aşama değiştirir.
      currentMatch()?.submitRaid(this.source.commands);
      this.time.delayedCall(END_DELAY_MS, () =>
        this.scene.start(SceneKey.Waiting, { reason: 'report' }),
      );
      return;
    }
    updateSession({ raidResult: result });
    this.time.delayedCall(END_DELAY_MS, () =>
      this.scene.start(SceneKey.RaidResult, {
        village: this.raid.village,
        replay: { input: this.raid, commands: [...this.source.commands] },
      }),
    );
  }

  /** Tekrar alt çubuğu: hız (1x/2x), Baştan, Kapat (geldiği ekrana döner). */
  private buildReplayBar(ui: Phaser.GameObjects.Container): void {
    const replay = this.replay!;
    const label = () => `Hız: ${this.source.speed}x`;
    const speed: Button = new Button(
      this,
      REPLAY_BAR.speed.x,
      CARD.y,
      `Hız: ${replay.speed ?? 1}x`,
      () => {
        this.source.setSpeed(nextSpeed(this.source.speed));
        speed.setText(label());
      },
      { width: REPLAY_BAR.speed.width },
    );
    const restart = new Button(
      this,
      REPLAY_BAR.restart.x,
      CARD.y,
      'Baştan',
      () => this.scene.restart({ replay: { ...replay, speed: this.source.speed } }),
      { width: REPLAY_BAR.restart.width },
    );
    const close = new Button(
      this,
      REPLAY_BAR.close.x,
      CARD.y,
      'Kapat',
      () => this.scene.start(replay.back.scene, replay.back.data),
      { width: REPLAY_BAR.close.width },
    );
    ui.add([speed, restart, close]);
  }

  /** Tekrarda motora verilen komutlar: bırakılan slot kartı, sancak bayrağı. */
  private showReplayCommands(commands: readonly Command[]): void {
    for (const c of commands) {
      if (c.type === 'raidDrop') {
        this.dropped.add(c.slot);
        sound.play('place');
      } else if (c.type === 'raidOrder') {
        const t = c.target;
        if (t.kind === 'structure') {
          const base = this.village.structure(t.structureId)?.base;
          if (base) this.placeFlag(c.slot, base, t.structureId);
        } else {
          this.placeFlag(c.slot, this.village.toScreen(t), null);
        }
      }
    }
  }

  /** Altın/odun ikonlu yazı (ikon yoksa düz yazı). */
  private resourceText(
    x: number,
    y: number,
    s: string,
    size: string,
    color: string = TextColors.primary,
  ): ResourceText {
    return new ResourceText(this, x, y, s, { fontFamily: FONT_FAMILY, fontSize: size, color });
  }

  private text(
    x: number,
    y: number,
    s: string,
    size: string,
    color: string = TextColors.primary,
  ): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, s, { fontFamily: FONT_FAMILY, fontSize: size, color })
      .setOrigin(0.5);
  }
}
