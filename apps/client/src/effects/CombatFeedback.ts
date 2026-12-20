import {
  balance,
  type FrameStructure,
  type FrameUnit,
  type SimEvent,
  type Vec2,
} from '@microwars/shared';
import { attackCues, eventSound, HpDropWatcher } from '../audio/cues';
import { sound } from '../audio/SoundManager';
import type { HitEffects } from './HitEffects';

/** Dünya yarıçapını ekran elipsine çevirir (sahnenin izdüşümüyle). */
type Radii = (worldRadius: number) => { rx: number; ry: number };

/**
 * Savaş ve baskın için ortak geri bildirim: kare canı düşünce kıvılcım + vuruş sesi, olaylarda
 * ses ve toz, güvenilir atış verisinde (kaynağı belli 'damage') ok izi / büyü halkası.
 * Kural hesaplamaz; yalnızca çizilen kare ve olaylar.
 */
export class CombatFeedback {
  private readonly unitHp = new HpDropWatcher<number>();
  private readonly structureHp = new HpDropWatcher<string>();
  private readonly screens = new Map<number, Vec2>();
  private readonly champions = new Map<number, string>();

  constructor(
    private readonly effects: HitEffects,
    private readonly radii: Radii,
    /** Yapının ekrandaki tabanı (baskın); savaşta yok. */
    private readonly structureBase: (id: string) => Vec2 | undefined = () => undefined,
  ) {}

  /** Çizilen birimler (ekran konumu ile); canı düşene vuruş. */
  units(units: readonly FrameUnit[], screenOf: (u: FrameUnit) => Vec2): void {
    for (const u of units) {
      this.screens.set(u.id, screenOf(u));
      this.champions.set(u.id, u.championId);
    }
    for (const id of this.unitHp.update(units)) this.hit(this.screens.get(id));
  }

  structures(structures: readonly FrameStructure[]): void {
    for (const id of this.structureHp.update(structures)) this.hit(this.structureBase(id));
  }

  events(events: readonly SimEvent[]): void {
    for (const e of events) {
      const id = eventSound(e);
      if (id) sound.play(id);
      if (e.type === 'death') {
        const at = this.screens.get(e.unitId);
        if (at) this.effects.dust(at);
      } else if (e.type === 'buildingDestroyed') {
        const at = this.structureBase(e.structureId);
        if (at) this.effects.collapse(at);
      }
    }
    for (const cue of attackCues(events, (id) => this.championOf(id)?.behavior)) {
      const from = this.screens.get(cue.sourceId);
      const to =
        typeof cue.targetId === 'number'
          ? this.screens.get(cue.targetId)
          : this.structureBase(cue.targetId);
      if (!from || !to) continue;
      sound.play(cue.kind);
      if (cue.kind === 'arrow') this.effects.arrow(from, to);
      else {
        const { rx, ry } = this.radii(this.championOf(cue.sourceId)?.splashRadius ?? 0);
        this.effects.ring(to, rx, ry);
      }
    }
  }

  private championOf(unitId: number) {
    const id = this.champions.get(unitId);
    return id === undefined ? undefined : balance.champions[id];
  }

  private hit(at: Vec2 | undefined): void {
    if (!at) return;
    this.effects.spark(at);
    sound.play('hit');
  }
}
