import {
  TICK_MS,
  type Balance,
  type Command,
  type RaidInput,
  type RaidResult,
  type SimEvent,
  type SimFrame,
  type SlotIndex,
  type Tick,
} from '@microwars/shared';
import { createRaidEngine } from '@microwars/sim';
import { advanceFixedStep } from '../battle/fixedStep';
import { browserClock, MAX_STEPS_PER_FRAME, type FrameClock } from '../battle/LocalSimSource';

/**
 * Baskını tarayıcıda çalıştıran kaynak: 50 ms sabit adım (LocalSimSource ile aynı biriktirici).
 * Komutlar bir sonraki tick'e işaretlenir ve kaydedilir (online'da sunucu doğrulaması için).
 * Kural hesaplamaz; geçersiz bırakmayı sim yok sayar.
 */
export class RaidSource {
  readonly frameIntervalMs = TICK_MS;
  private readonly engine;
  private frameListeners: ((frame: SimFrame) => void)[] = [];
  private eventListeners: ((events: readonly SimEvent[]) => void)[] = [];
  private endListeners: ((result: RaidResult) => void)[] = [];
  private handle: number | null = null;
  private last = 0;
  private accumulator = 0;
  private finished = false;
  private lastTick: Tick = 0;
  private queued: Command[] = [];
  private readonly log: Command[] = [];

  constructor(
    balance: Balance,
    private readonly input: RaidInput,
    private readonly clock: FrameClock = browserClock,
  ) {
    this.engine = createRaidEngine(balance);
  }

  /** Motora verilmiş tüm komutlar (tick sırasıyla). */
  get commands(): readonly Command[] {
    return this.log;
  }

  onFrame(listener: (frame: SimFrame) => void): void {
    this.frameListeners.push(listener);
  }

  onEvents(listener: (events: readonly SimEvent[]) => void): void {
    this.eventListeners.push(listener);
  }

  onEnd(listener: (result: RaidResult) => void): void {
    this.endListeners.push(listener);
  }

  /** Slotu tek grup halinde bırakır (köy koordinatı); bir sonraki tick'te uygulanır. */
  drop(slot: SlotIndex, x: number, y: number): void {
    if (this.finished) return;
    this.queued.push({ type: 'raidDrop', tick: this.lastTick + 1, slot, x, y });
  }

  start(): void {
    if (this.handle !== null || this.finished) return;
    this.engine.init(this.input);
    this.last = this.clock.now();
    this.accumulator = 0;
    this.schedule();
  }

  stop(): void {
    if (this.handle !== null) this.clock.cancel(this.handle);
    this.handle = null;
  }

  private schedule(): void {
    this.handle = this.clock.request(() => this.loop());
  }

  private loop(): void {
    const now = this.clock.now();
    const { steps, accumulator } = advanceFixedStep(
      this.accumulator,
      now - this.last,
      TICK_MS,
      MAX_STEPS_PER_FRAME,
    );
    this.last = now;
    this.accumulator = accumulator;
    for (let i = 0; i < steps && !this.finished; i++) this.step();
    if (this.finished) this.handle = null;
    else this.schedule();
  }

  private step(): void {
    const commands = this.queued.map((c) => ({ ...c, tick: this.lastTick + 1 }));
    this.queued = [];
    this.log.push(...commands);
    const frame = this.engine.step(commands);
    this.lastTick = frame.tick;
    for (const l of this.frameListeners) l(frame);
    if (frame.events.length) for (const l of this.eventListeners) l(frame.events);
    if (this.engine.isFinished()) {
      this.finished = true;
      const result = this.engine.result();
      for (const l of this.endListeners) l(result);
    }
  }
}
