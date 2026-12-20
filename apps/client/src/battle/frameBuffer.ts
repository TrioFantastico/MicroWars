import {
  TICK_MS,
  type FrameStructure,
  type FrameUnit,
  type SimEvent,
  type SimFrame,
  type Tick,
} from '@microwars/shared';

/** Çizim, en son kareden bu kadar kare aralığı geride kalırsa ileri atlanır. */
const MAX_LAG_INTERVALS = 3;

/** Ara değerlenmiş birim: konum iki kare arasında, can ve durum ulaşılan kareden. */
export type SampledUnit = FrameUnit;

/**
 * Kare tamponu + ara değerleme (saf, Phaser'sız). Çizim, kaynağın bir kare aralığı kadar
 * geriden gelir; böylece her an iki kare arasında kalır. Olaylar çizilen tick onlara
 * ulaşınca bir kez verilir.
 */
export class FrameBuffer {
  private frames: SimFrame[] = [];
  private events: SimEvent[] = [];
  private renderTick: number | null = null;
  private readonly delayTicks: number;
  private readonly maxLagTicks: number;
  private readonly samples: SampledUnit[] = [];
  private readonly indexById = new WeakMap<SimFrame, Map<number, FrameUnit>>();

  constructor(
    frameIntervalMs: number,
    private readonly tickMs: number = TICK_MS,
  ) {
    this.delayTicks = frameIntervalMs / tickMs;
    this.maxLagTicks = this.delayTicks * MAX_LAG_INTERVALS;
  }

  get hasFrame(): boolean {
    return this.frames.length > 0;
  }

  /** Çizilen tick (kesirli); kare gelmeden null. */
  get tick(): number | null {
    if (this.renderTick === null) return null;
    return Math.max(this.renderTick, this.frames[0]!.tick);
  }

  get latestTick(): Tick | null {
    return this.frames.length ? this.frames[this.frames.length - 1]!.tick : null;
  }

  pushFrame(frame: SimFrame): void {
    const latest = this.latestTick;
    if (latest !== null && frame.tick <= latest) return;
    this.frames.push(frame);
    if (this.renderTick === null) this.renderTick = frame.tick - this.delayTicks;
  }

  pushEvents(events: readonly SimEvent[]): void {
    this.events.push(...events);
  }

  /**
   * Çizim saatini ilerletir; en son kareyi geçmez, çok geride kalırsa yetişir (sekme gizlenip
   * dönünce, ağ takılınca). Yetişme bir meteoru atlamaz: verilmemiş 'cast' tick'inde durur,
   * uyarı süren meteorun 'impact'i verilene kadar normal hızda oynar.
   */
  advance(dtMs: number): void {
    const latest = this.latestTick;
    if (this.renderTick === null || latest === null) return;
    let t = this.renderTick + Math.max(0, dtMs) / this.tickMs;
    if (latest - t > this.maxLagTicks)
      t = Math.max(t, Math.min(latest - this.delayTicks, this.skipLimit()));
    this.renderTick = Math.min(t, latest);
    this.prune();
  }

  /** Yetişmenin varabileceği en ileri tick: ilk verilmemiş meteor olayına göre. */
  private skipLimit(): number {
    let first: SimEvent | undefined;
    for (const e of this.events) {
      if (e.type === 'meteor' && (!first || e.tick < first.tick)) first = e;
    }
    if (!first || first.type !== 'meteor') return Infinity;
    // Önce impact geliyorsa cast'i verilmiş, uyarısı ekranda: atlanmaz.
    return first.phase === 'cast' ? first.tick : -Infinity;
  }

  /** Çizilen tick'teki birimler. Dönen dizi ve nesneler sonraki çağrıda yeniden kullanılır. */
  sample(): readonly SampledUnit[] {
    const t = this.tick;
    if (t === null) return [];
    const i = this.floorIndex(t);
    const a = this.frames[i]!;
    const b = this.frames[i + 1];
    const alpha = b ? (t - a.tick) / (b.tick - a.tick) : 0;
    const from = this.index(a);
    const target = b ?? a;
    this.samples.length = target.units.length;
    target.units.forEach((u, k) => {
      const prev = from.get(u.id) ?? u;
      const out = (this.samples[k] ??= { ...u });
      out.id = u.id;
      out.team = u.team;
      out.slot = u.slot;
      out.championId = u.championId;
      out.x = prev.x + (u.x - prev.x) * alpha;
      out.y = prev.y + (u.y - prev.y) * alpha;
      out.hp = prev.hp;
      out.maxHp = prev.maxHp;
      out.state = prev.state;
    });
    return this.samples;
  }

  /** Çizilen tick'e ulaşılmış karedeki yapılar (baskın; ara değerlenmez). */
  structures(): readonly FrameStructure[] {
    const t = this.tick;
    if (t === null) return [];
    return this.frames[this.floorIndex(t)]!.structures;
  }

  /** Çizilen tick'e ulaşmış, henüz verilmemiş olaylar (her olay bir kez). */
  takeEvents(): SimEvent[] {
    const t = this.tick;
    if (t === null || this.events.length === 0) return [];
    const reached = Math.floor(t);
    const due = this.events.filter((e) => e.tick <= reached);
    if (due.length) this.events = this.events.filter((e) => e.tick > reached);
    return due;
  }

  /** Çizilen tick'ten önceki, artık gerekmeyen kareleri atar. */
  private prune(): void {
    const t = this.tick;
    if (t === null) return;
    const i = this.floorIndex(t);
    if (i > 0) this.frames.splice(0, i);
  }

  /** tick'i t'den küçük/eşit son karenin sırası. */
  private floorIndex(t: number): number {
    let i = 0;
    while (i + 1 < this.frames.length && this.frames[i + 1]!.tick <= t) i++;
    return i;
  }

  private index(frame: SimFrame): Map<number, FrameUnit> {
    let map = this.indexById.get(frame);
    if (!map) {
      map = new Map(frame.units.map((u) => [u.id, u]));
      this.indexById.set(frame, map);
    }
    return map;
  }
}

/** Çizilen tick'ten sayaç: savaş süresi - geçen süre (tam saniye, yukarı yuvarlı). */
export function battleSecondsLeft(
  tick: number,
  maxSeconds: number,
  tickMs: number = TICK_MS,
): number {
  return Math.max(0, Math.ceil(maxSeconds - (tick * tickMs) / 1000));
}
