import Phaser from 'phaser';
import {
  balance,
  type BattleResult,
  type ChampionId,
  type FrameUnit,
  type SimEvent,
  type Team,
  type Vec2,
} from '@microwars/shared';
import type { BattleSource } from '../battle/BattleSource';
import { championLook } from '../battle/championLook';
import { battleSecondsLeft, FrameBuffer } from '../battle/frameBuffer';
import { LocalSimSource } from '../battle/LocalSimSource';
import { buildLocalMatchInput } from '../battle/matchInput';
import { slotStartHp, teamSummary } from '../battle/summary';
import { UnitView } from '../battle/UnitView';
import { getSession, isOnline, SceneKey, updateSession } from '../flow/session';
import { currentMatch } from '../net/OnlineMatch';
import { groupScreenRadii } from '../placement/groupShape';
import { SIDE_COLORS, sideOf, teamPalette, type Side } from '../ui/side';
import { Colors, FONT_FAMILY, FontSize, TextColors } from '../ui/theme';
import { PhaseScene } from './PhaseScene';

/** Sonuç ekranına geçmeden önce bekleme (görsel). */
const END_DELAY_MS = 1500;
/** Yerel motorun tohumu için üst sınır (int32). */
const SEED_RANGE = 0x7fffffff;

/** Alt şerit: solda kendi, sağda rakip slotları (px). */
const SLOT = { width: 104, height: 64, gap: 8, margin: 24, y: 664 } as const;
const HP_BAR = { y: 608, height: 14 } as const;
const SIDE_LABEL_Y = 588;
const SLOT_NAME_DY = -14;
const SLOT_COUNT_DY = 12;

interface SideBar {
  counts: Phaser.GameObjects.Text[];
  /** Slot başına başlangıç toplam canı; ilk kareden bir kez alınır. */
  startHp: number[] | null;
  hpFill: Phaser.GameObjects.Rectangle;
}

const otherTeam = (team: Team): Team => (team === 0 ? 1 : 0);

/**
 * Meydan savaşı: kaynaktan gelen kareleri tampona alır, bir kare aralığı geriden ara
 * değerleyerek çizer. Kural hesaplamaz; savaşı kaynağın onEnd'i bitirir.
 */
export class BattleScene extends PhaseScene {
  protected readonly heading = 'Meydan Savaşı';
  protected readonly next = SceneKey.Result;

  private source!: BattleSource;
  private buffer!: FrameBuffer;
  private views = new Map<number, UnitView>();
  private timerText!: Phaser.GameObjects.Text;
  private bars!: Record<Side, SideBar>;
  private forward!: Record<Team, Vec2>;
  private ended = false;

  constructor() {
    super(SceneKey.Battle);
  }

  protected durationSeconds(): number {
    return balance.timings.battleMaxSeconds;
  }

  override create(): void {
    this.views = new Map();
    this.ended = false;
    super.create();
    this.forward = { 0: this.forwardOf(0), 1: this.forwardOf(1) };

    this.source = this.createSource();
    this.buffer = new FrameBuffer(this.source.frameIntervalMs);
    this.source.onFrame((f) => {
      this.captureStartHp(f.units);
      this.buffer.pushFrame(f);
    });
    this.source.onEvents((e) => this.buffer.pushEvents(e));
    this.source.onEnd((r) => this.finish(r));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.source.stop());
    this.source.start();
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
    );
  }

  /** Sayaç tick'ten; bitince sahneyi değiştirmez. */
  protected override createTimer(x: number, y: number): Phaser.GameObjects.GameObject {
    this.timerText = this.add
      .text(x, y, String(this.durationSeconds()), {
        fontFamily: FONT_FAMILY,
        fontSize: FontSize.heading,
        color: TextColors.primary,
      })
      .setOrigin(0.5);
    return this.timerText;
  }

  /** İleri yok: solda kendi, sağda rakibin slotları; kalan asker ve can oranı. */
  protected override buildBottomBar(): void {
    const session = getSession();
    this.bars = {
      own: this.buildSideBar(session.squad, 'own'),
      enemy: this.buildSideBar(session.opponentSquad, 'enemy'),
    };
  }

  override update(_time: number, delta: number): void {
    const buffer = this.buffer;
    if (!buffer) return;
    buffer.advance(delta);
    const tick = buffer.tick;
    // Kare gelmeden çizim yapılmaz.
    if (tick === null) return;
    const now = this.time.now;

    for (const e of buffer.takeEvents()) this.playEvent(e, now);
    const units = buffer.sample();
    for (const u of units) {
      const view = this.viewFor(u);
      view.update(u, this.arenaView.toScreen(u), now);
    }
    this.timerText.setText(String(battleSecondsLeft(tick, balance.timings.battleMaxSeconds)));
    this.updateBars(units);
  }

  private playEvent(e: SimEvent, now: number): void {
    if (e.type === 'death') this.views.get(e.unitId)?.die(now);
  }

  /** Görünüm birim başına bir kez kurulur, sonra yeniden kullanılır. */
  private viewFor(u: FrameUnit): UnitView {
    let view = this.views.get(u.id);
    if (!view) {
      view = new UnitView(this, {
        radius: groupScreenRadii(balance.battle.unitRadius, this.arenaView.iso).rx,
        ring: teamPalette(u.team, getSession().team).unit,
        look: championLook(u.championId, Object.keys(balance.champions)),
        forward: this.forward[u.team],
      });
      this.uiCamera.ignore(view.container);
      this.views.set(u.id, view);
    }
    return view;
  }

  private captureStartHp(units: readonly FrameUnit[]): void {
    const team = getSession().team;
    for (const t of [team, otherTeam(team)]) {
      const bar = this.bars[sideOf(t, team)];
      bar.startHp ??= slotStartHp(units, t, bar.counts.length);
    }
  }

  private updateBars(units: readonly FrameUnit[]): void {
    const team = getSession().team;
    for (const t of [team, otherTeam(team)]) {
      const bar = this.bars[sideOf(t, team)];
      if (!bar.startHp) continue;
      const summary = teamSummary(units, t, bar.startHp);
      bar.counts.forEach((text, slot) => text.setText(String(summary.alive[slot] ?? 0)));
      bar.hpFill.setScale(summary.hpRatio, 1);
    }
  }

  private finish(result: BattleResult): void {
    if (this.ended) return;
    this.ended = true;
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
        this.addText(x, SLOT.y + SLOT_NAME_DY, championId, FontSize.tiny),
        count,
      ]);
      return count;
    });
    const hpFill = this.add
      .rectangle(left, HP_BAR.y, total, HP_BAR.height, color)
      .setOrigin(0, 0.5);
    this.ui.add([
      this.add.rectangle(left, HP_BAR.y, total, HP_BAR.height, Colors.hpBack).setOrigin(0, 0.5),
      hpFill,
      this.addText(left, SIDE_LABEL_Y, side === 'own' ? 'Sen' : 'Rakip', FontSize.tiny).setOrigin(
        0,
        0.5,
      ),
    ]);
    return { counts, startHp: null, hpFill };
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
