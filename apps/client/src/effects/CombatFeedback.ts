import {
  balance,
  type FrameStructure,
  type FrameUnit,
  type SimEvent,
  type Vec2,
} from '@microwars/shared';
import type { UnitCue } from '../battle/UnitView';
import { soundProfile } from '../audio/championSounds';
import { ChargeTracker } from '../audio/charge';
import { attackCues, eventSound, HpDropWatcher } from '../audio/cues';
import { sound } from '../audio/SoundManager';
import type { SoundId } from '../audio/recipes';
import type { HitEffects } from './HitEffects';
import { collapseIntensity, GIANT_STEP_SHAKE } from './impactConfig';
import type { Shaker } from './Shaker';

/** Dünya yarıçapını ekran elipsine çevirir (sahnenin izdüşümüyle). */
type Radii = (worldRadius: number) => { rx: number; ry: number };

export interface CombatFeedbackOptions {
  effects: HitEffects;
  shaker: Shaker;
  radii: Radii;
  /** Ekran noktasının sol-sağ dağılımı. */
  panOf: (at: Vec2) => number;
  /** Yapının ekrandaki tabanı (baskın); savaşta yok. */
  structureBase?: (id: string) => Vec2 | undefined;
  /** Yapının taban alanı (bina yıkılma şiddeti için). */
  structureArea?: (id: string) => number;
}

/**
 * Savaş ve baskın için ortak geri bildirim. Kural hesaplamaz; yalnızca çizilen kare, olaylar
 * ve animasyon kareleri:
 * - kare canı düşünce kıvılcım + vuruş sesi;
 * - olaylarda ses, toz, boyuta göre bina yıkılması;
 * - saldırı/yürüme animasyon karesinde şampiyon profilinin atış, vuruş ve adım sesi;
 * - grup başına hücum nidası (ChargeTracker);
 * - kaynağı belli 'damage' olayında (yerel sim) ok izi / büyü halkası ve isabet sesi.
 */
export class CombatFeedback {
  private readonly unitHp = new HpDropWatcher<number>();
  private readonly structureHp = new HpDropWatcher<string>();
  private readonly screens = new Map<number, Vec2>();
  private readonly champions = new Map<number, string>();
  private readonly charges = new ChargeTracker();
  private readonly structureBase: (id: string) => Vec2 | undefined;
  private readonly structureArea: (id: string) => number;
  private aliveStructures: Vec2[] = [];

  constructor(private readonly o: CombatFeedbackOptions) {
    this.structureBase = o.structureBase ?? (() => undefined);
    this.structureArea = o.structureArea ?? (() => 1);
  }

  /** Çizilen birimler (ekran konumu ile); canı düşene vuruş, gruplara hücum nidası. */
  units(units: readonly FrameUnit[], screenOf: (u: FrameUnit) => Vec2, nowMs: number): void {
    for (const u of units) {
      this.screens.set(u.id, screenOf(u));
      this.champions.set(u.id, u.championId);
    }
    for (const id of this.unitHp.update(units)) this.hit(this.screens.get(id));
    const shouts = this.charges.update(
      units,
      nowMs,
      (team) => this.enemiesOf(units, team),
      (id) => balance.champions[id]?.range ?? 0,
      (id) => soundProfile(id).charge !== undefined,
    );
    for (const s of shouts)
      this.play(soundProfile(s.championId).charge, this.screens.get(s.unitId));
  }

  structures(structures: readonly FrameStructure[]): void {
    this.aliveStructures = structures.filter((s) => !s.destroyed);
    for (const id of this.structureHp.update(structures)) this.hit(this.structureBase(id));
  }

  /** UnitView'in animasyon tetiği. */
  unitCue(unitId: number, cue: UnitCue): void {
    const championId = this.champions.get(unitId);
    if (championId === undefined) return;
    const profile = soundProfile(championId);
    const at = this.screens.get(unitId);
    if (cue === 'attack') {
      this.play(profile.shot ?? profile.swing, at);
    } else {
      this.play(profile.step, at);
      if (profile.stepShake) this.o.shaker.shake(GIANT_STEP_SHAKE.ms, GIANT_STEP_SHAKE.px);
    }
  }

  events(events: readonly SimEvent[]): void {
    for (const e of events) {
      if (e.type === 'death') {
        const at = this.screens.get(e.unitId);
        this.play('death', at);
        if (at) this.o.effects.dust(at);
      } else if (e.type === 'buildingDestroyed') {
        const at = this.structureBase(e.structureId);
        const intensity = collapseIntensity(this.structureArea(e.structureId));
        sound.play('buildingCollapse', { intensity, pan: at ? this.o.panOf(at) : 0 });
        if (at) this.o.effects.collapse(at, intensity);
      } else if (e.type !== 'meteor') {
        // Meteor sahnede (MeteorFx); burada kalan olay sesleri (ganimet).
        const id = eventSound(e);
        if (id) sound.play(id);
      }
    }
    for (const cue of attackCues(events, (id) => this.championOf(id)?.behavior)) {
      const from = this.screens.get(cue.sourceId);
      const to =
        typeof cue.targetId === 'number'
          ? this.screens.get(cue.targetId)
          : this.structureBase(cue.targetId);
      if (!from || !to) continue;
      const championId = this.champions.get(cue.sourceId);
      if (championId !== undefined) this.play(soundProfile(championId).impact, to);
      if (cue.kind === 'arrow') this.o.effects.arrow(from, to);
      else {
        const { rx, ry } = this.o.radii(this.championOf(cue.sourceId)?.splashRadius ?? 0);
        this.o.effects.ring(to, rx, ry);
      }
    }
  }

  /** Savaşta karşı takımın birimleri, baskında ayakta yapılar. */
  private enemiesOf(units: readonly FrameUnit[], team: number): readonly Vec2[] {
    if (this.aliveStructures.length) return this.aliveStructures;
    return units.filter((u) => u.team !== team && u.state !== 'dead');
  }

  private championOf(unitId: number) {
    const id = this.champions.get(unitId);
    return id === undefined ? undefined : balance.champions[id];
  }

  private play(id: SoundId | undefined, at: Vec2 | undefined): void {
    if (id) sound.play(id, { pan: at ? this.o.panOf(at) : 0 });
  }

  private hit(at: Vec2 | undefined): void {
    if (!at) return;
    this.o.effects.spark(at);
    this.play('hit', at);
  }
}
