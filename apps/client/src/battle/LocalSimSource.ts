import {
  TICK_MS,
  type AbilityId,
  type Balance,
  type BattleResult,
  type Command,
  type MatchInput,
  type SimEvent,
  type SimFrame,
  type Team,
  type Tick,
} from '@microwars/shared';
import { createBattleEngine } from '@microwars/sim';
import type { BattleSource } from './BattleSource';
import { advanceFixedStep } from './fixedStep';

/** Sekme arka plandan dönünce tek karede işlenecek en fazla adım. */
export const MAX_STEPS_PER_FRAME = 5;

/** Zamanlayıcı; testlerde sahtesi verilir. */
export interface FrameClock {
  now(): number;
  request(callback: () => void): number;
  cancel(handle: number): void;
}

export const browserClock: FrameClock = {
  now: () => performance.now(),
  request: (cb) => requestAnimationFrame(cb),
  cancel: (h) => cancelAnimationFrame(h),
};

/**
 * Motoru tarayıcıda çalıştıran kaynak (antrenman; online'da ServerSource).
 * 50 ms sabit adım, biriktirici ile; her adımın karesi ve olayları dinleyicilere gider.
 */
export class LocalSimSource implements BattleSource {
  readonly frameIntervalMs = TICK_MS;
  private readonly engine;
  private frameListeners: ((frame: SimFrame) => void)[] = [];
  private eventListeners: ((events: readonly SimEvent[]) => void)[] = [];
  private endListeners: ((result: BattleResult) => void)[] = [];
  private handle: number | null = null;
  private last = 0;
  private accumulator = 0;
  private finished = false;
  private lastTick: Tick = 0;
  private queued: Command[] = [];

  constructor(
    balance: Balance,
    private readonly input: MatchInput,
    /** Oyuncunun takımı (yetenek komutları bu takım adına). */
    private readonly team: Team,
    private readonly clock: FrameClock = browserClock,
  ) {
    this.engine = createBattleEngine(balance);
  }

  onFrame(listener: (frame: SimFrame) => void): void {
    this.frameListeners.push(listener);
  }

  onEvents(listener: (events: readonly SimEvent[]) => void): void {
    this.eventListeners.push(listener);
  }

  onEnd(listener: (result: BattleResult) => void): void {
    this.endListeners.push(listener);
  }

  /** Sim hak/arena dışını kendisi yok sayar; red bildirimi yoktur. */
  onAbilityRejected(): void {}

  /** Komut bir sonraki adımın tick'iyle (son kare + 1) motora verilir. */
  castAbility(abilityId: AbilityId, x: number, y: number): void {
    if (this.finished) return;
    this.queued.push({
      type: 'ability',
      tick: this.lastTick + 1,
      team: this.team,
      abilityId,
      x,
      y,
    });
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
    const commands = this.queued;
    this.queued = [];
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
