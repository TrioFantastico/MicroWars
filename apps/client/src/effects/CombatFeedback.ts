import {
  balance,
  type FrameStructure,
  type FrameUnit,
  type SimEvent,
  type Vec2,
} from '@microwars/shared';
import type { UnitCue } from '../battle/UnitView';
import { soundProfile, type SoundProfile } from '../audio/championSounds';
import { AMBIENCE, ambienceGain, RUN_LOOP, runLoopGain } from '../audio/atmosphere';
import { ChargeTracker, ShoutScheduler, type ChargeShout } from '../audio/charge';
import { attackCues, eventSound, HpDropWatcher, type AttackCue } from '../audio/cues';
import { sound } from '../audio/SoundManager';
import type { SoundId } from '../audio/recipes';
import type { HitEffects } from './HitEffects';
import { FLIGHT } from './flight';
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
  /** Büyü topu varınca hasar alan birimi parlatır (savaş); baskında hedef yapıdır, yok. */
  flashUnit?: (id: number) => void;
  /** Top yolda: can düşüşünün anlık parlaması bu süre bekler (varışta flashUnit parlatır). */
  holdFlash?: (id: number, ms: number) => void;
  /** Büyücü bu anda atış yaptı (saldırı animasyonu atış karesine oturur). */
  castUnit?: (id: number) => void;
}

/**
 * Savaş ve baskın için ortak geri bildirim. Kural hesaplamaz; yalnızca çizilen kare, olaylar
 * ve animasyon kareleri:
 * - kare canı düşünce kıvılcım + vuruş sesi;
 * - olaylarda ses, toz, boyuta göre bina yıkılması;
 * - saldırı/yürüme animasyon karesinde şampiyon profilinin atış, vuruş ve adım sesi;
 * - grup başına hücum nidası (ChargeTracker) ve savaş boyunca 4-7 sn'de bir rastgele nida
 *   (ShoutScheduler; aynı anda en fazla iki);
 * - kısık battle_loop (yaşayan azaldıkça kısılır) ve yürüyen goblin grubuna koşu döngüsü;
 * - kaynağı belli 'damage' olayında (yerel sim ve online) uçan ok / büyü topu ve isabet sesi.
 */
export class CombatFeedback {
  private readonly unitHp = new HpDropWatcher<number>();
  private readonly structureHp = new HpDropWatcher<string>();
  private readonly screens = new Map<number, Vec2>();
  private readonly champions = new Map<number, string>();
  /** Dünya konumu (büyünün asıl hedefi: büyücüye en yakın kurban). */
  private readonly positions = new Map<number, Vec2>();
  /** Büyü topu bekleyen birimler: bu ana kadar can düşüşü kıvılcımı/sesi yok. */
  private readonly heldUntil = new Map<number, number>();
  private readonly charges = new ChargeTracker();
  private readonly structureBase: (id: string) => Vec2 | undefined;
  private readonly structureArea: (id: string) => number;
  private readonly shouts = new ShoutScheduler();
  private aliveStructures: Vec2[] = [];
  /** Atmosfer için en kalabalık an (birim + ayakta yapı). */
  private peakAlive = 0;
  private readonly runKeys = new Set<string>();
  private ended = false;

  constructor(private readonly o: CombatFeedbackOptions) {
    this.structureBase = o.structureBase ?? (() => undefined);
    this.structureArea = o.structureArea ?? (() => 1);
  }

  /**
   * Karenin olayları, birimler çizilmeden ÖNCE: büyücünün atışı animasyonu başlatır, hasar
   * alanların parlaması ve kıvılcımı topun varışına bırakılır.
   */
  prepare(events: readonly SimEvent[], nowMs: number): void {
    for (const cue of this.cuesOf(events)) {
      if (cue.kind !== 'spell') continue;
      this.o.castUnit?.(cue.sourceId);
      for (const id of cue.targetIds) {
        if (typeof id !== 'number') continue;
        this.heldUntil.set(id, nowMs + FLIGHT.orb.maxMs);
        this.o.holdFlash?.(id, FLIGHT.orb.maxMs);
      }
    }
  }

  /** Çizilen birimler (ekran konumu ile); canı düşene vuruş, gruplara hücum nidası. */
  units(units: readonly FrameUnit[], screenOf: (u: FrameUnit) => Vec2, nowMs: number): void {
    for (const u of units) {
      this.screens.set(u.id, screenOf(u));
      this.champions.set(u.id, u.championId);
      this.positions.set(u.id, { x: u.x, y: u.y });
    }
    for (const id of this.unitHp.update(units)) {
      if (nowMs >= (this.heldUntil.get(id) ?? 0)) this.hit(this.screens.get(id));
    }
    if (this.ended) return;
    const canShout = (id: string) => soundProfile(id).charge !== undefined;
    const shouts = this.charges.update(
      units,
      nowMs,
      (team) => this.enemiesOf(units, team),
      (id) => balance.champions[id]?.range ?? 0,
      canShout,
    );
    const alive = units.filter((u) => u.state !== 'dead');
    const random = this.shouts.pick(groupLeads(alive.filter((u) => canShout(u.championId))), nowMs);
    for (const s of random ? [...shouts, random] : shouts) this.shout(s, nowMs);
    this.ambience(alive.length + this.aliveStructures.length);
    this.runLoops(alive);
  }

  /** Savaş/baskın bitti: döngüler yumuşakça susar, yeni nida yok. Tekrar çağrılabilir. */
  end(): void {
    this.ended = true;
    sound.stopLoops(AMBIENCE_KEY, AMBIENCE.fadeOutS);
    sound.stopLoops(RUN_KEY, RUN_LOOP.fadeOutS);
    this.runKeys.clear();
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
      // Büyücünün atış sesi gerçek atışta (events), animasyon karesinde değil.
      if (balance.champions[championId]?.behavior === 'aoe') return;
      this.play(profile.shot ?? profile.swing, at);
    } else {
      // Koşu döngüsü dosyası varsa adım onunla; yoksa adım sentezi.
      if (!(profile.run && sound.hasFile(profile.run))) this.play(profile.step, at);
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
    for (const cue of this.cuesOf(events)) {
      const from = this.screens.get(cue.sourceId);
      const targetId = cue.kind === 'spell' ? this.spellTarget(cue) : cue.targetId;
      const to =
        typeof targetId === 'number' ? this.screens.get(targetId) : this.structureBase(targetId);
      if (!from || !to) continue;
      const championId = this.champions.get(cue.sourceId);
      const profile = championId === undefined ? {} : soundProfile(championId);
      if (cue.kind === 'arrow') {
        this.play(profile.impact, to);
        if (!this.o.effects.projectile('arrow', from, to)) this.o.effects.arrow(from, to);
      } else {
        const { rx, ry } = this.o.radii(this.championOf(cue.sourceId)?.splashRadius ?? 0);
        this.play(profile.shot, from);
        const impact = () => {
          this.play(profile.impact, to);
          this.o.effects.ring(to, rx, ry);
          for (const id of cue.targetIds) if (typeof id === 'number') this.o.flashUnit?.(id);
        };
        if (!this.o.effects.projectile('orb', from, to, impact)) impact();
      }
    }
  }

  private cuesOf(events: readonly SimEvent[]): AttackCue[] {
    return attackCues(events, (id) => this.championOf(id)?.behavior);
  }

  /** Topun gittiği yer: büyücüye en yakın kurban (alanın merkezi); yapılarda ilk hedef. */
  private spellTarget(cue: AttackCue): number | string {
    const from = this.positions.get(cue.sourceId);
    let best = cue.targetId;
    let bestDist = Infinity;
    for (const id of cue.targetIds) {
      const at = typeof id === 'number' ? this.positions.get(id) : undefined;
      if (!from || !at) continue;
      const dist = Math.hypot(at.x - from.x, at.y - from.y);
      if (dist < bestDist) [best, bestDist] = [id, dist];
    }
    return best;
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

  private shout(s: ChargeShout, nowMs: number): void {
    const id = soundProfile(s.championId).charge;
    if (!id || !this.shouts.tryShout(nowMs, sound.durationOf(id))) return;
    this.play(id, this.screens.get(s.unitId));
  }

  private ambience(alive: number): void {
    this.peakAlive = Math.max(this.peakAlive, alive);
    sound.setLoop(AMBIENCE_KEY, 'battle_loop', ambienceGain(alive, this.peakAlive));
  }

  /** Yürüyen her goblin grubuna (takım + slot) bir koşu döngüsü, grubun ortasında. */
  private runLoops(alive: readonly FrameUnit[]): void {
    const groups = new Map<string, { name: NonNullable<SoundProfile['run']>; at: Vec2[] }>();
    for (const u of alive) {
      const name = soundProfile(u.championId).run;
      const at = this.screens.get(u.id);
      if (!name || u.state !== 'moving' || !at) continue;
      const key = `${RUN_KEY}${u.team}:${u.slot}`;
      const g = groups.get(key) ?? { name, at: [] };
      g.at.push(at);
      groups.set(key, g);
    }
    for (const key of this.runKeys) {
      if (!groups.has(key)) sound.stopLoops(key, RUN_LOOP.fadeOutS);
    }
    this.runKeys.clear();
    for (const [key, g] of groups) {
      const x = g.at.reduce((sum, p) => sum + p.x, 0) / g.at.length;
      const y = g.at.reduce((sum, p) => sum + p.y, 0) / g.at.length;
      if (sound.setLoop(key, g.name, runLoopGain(g.at.length), this.o.panOf({ x, y })))
        this.runKeys.add(key);
    }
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

const AMBIENCE_KEY = 'ambience';
const RUN_KEY = 'run:';

/** Her grubun (takım + slot) ilk birimi, nida için. */
function groupLeads(units: readonly FrameUnit[]): ChargeShout[] {
  const seen = new Map<string, ChargeShout>();
  for (const u of units) {
    const key = `${u.team}:${u.slot}`;
    if (!seen.has(key))
      seen.set(key, { team: u.team, slot: u.slot, championId: u.championId, unitId: u.id });
  }
  return [...seen.values()];
}
