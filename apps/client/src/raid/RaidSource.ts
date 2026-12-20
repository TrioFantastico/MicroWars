import {
  TICK_MS,
  type Balance,
  type Command,
  type RaidInput,
  type RaidOrderTarget,
  type RaidResult,
  type SimEvent,
  type SimFrame,
  type SlotIndex,
  type Tick,
} from '@microwars/shared';
import { createRaidEngine } from '@microwars/sim';
import { advanceFixedStep } from '../battle/fixedStep';
import { browserClock, MAX_STEPS_PER_FRAME, type FrameClock } from '../battle/LocalSimSource';
import { isValidDrop, orderAccepted } from './raid';

/** Tekrar izleme hızları. */
export type ReplaySpeed = 1 | 2;

export interface RaidSourceOptions {
  /**
   * Salt izleme: kaydedilmiş komutlar kendi tick'lerinde motora verilir (sunucunun yeniden
   * simülasyonu gibi); drop/order/retreat kapalıdır.
   */
  replay?: readonly Command[];
}

/**
 * Baskını tarayıcıda çalıştıran kaynak: 50 ms sabit adım (LocalSimSource ile aynı biriktirici).
 * Komutlar bir sonraki tick'e işaretlenir. Yalnızca motorun kabul edeceği komutlar (sim
 * kuralının aynası, son kareye göre) kuyruğa girer ve kaydedilir: online'da raidSubmit bunlardır.
 */
export class RaidSource {
  readonly frameIntervalMs = TICK_MS;
  private readonly engine;
  private frameListeners: ((frame: SimFrame) => void)[] = [];
  private eventListeners: ((events: readonly SimEvent[]) => void)[] = [];
  private endListeners: ((result: RaidResult) => void)[] = [];
  private commandListeners: ((commands: readonly Command[]) => void)[] = [];
  private readonly replayByTick: Map<Tick, Command[]> | null;
  /** Oyun saatinin gerçek zamana oranı (yalnız tekrar izlemede 2 olur). */
  private rate: ReplaySpeed = 1;
  private handle: number | null = null;
  private last = 0;
  private accumulator = 0;
  private finished = false;
  private lastTick: Tick = 0;
  private queued: Command[] = [];
  private readonly log: Command[] = [];
  private lastFrame: SimFrame | null = null;
  private readonly droppedSlots = new Set<SlotIndex>();
  private ordersUsed = 0;
  private started = false;

  constructor(
    private readonly balance: Balance,
    private readonly input: RaidInput,
    private readonly clock: FrameClock = browserClock,
    options: RaidSourceOptions = {},
  ) {
    this.engine = createRaidEngine(balance);
    this.replayByTick = options.replay ? groupByTick(options.replay) : null;
  }

  get isReplay(): boolean {
    return this.replayByTick !== null;
  }

  get speed(): ReplaySpeed {
    return this.rate;
  }

  /** Tekrar izleme hızı; canlı baskında yok sayılır. */
  setSpeed(speed: ReplaySpeed): void {
    if (this.isReplay) this.rate = speed;
  }

  /** Kalan sancak hakkı (kuyruktaki kabul edilmiş emirler düşülmüş). */
  get ordersLeft(): number {
    return this.balance.raid.bannerOrders - this.ordersUsed;
  }

  get isFinished(): boolean {
    return this.finished;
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

  /** Bir tick'te motora verilen komutlar (çizilen adımlarda; sancak bayrağı ve bırakma sesi için). */
  onCommands(listener: (commands: readonly Command[]) => void): void {
    this.commandListeners.push(listener);
  }

  /** Slotu tek grup halinde bırakır (köy koordinatı); bir sonraki tick'te uygulanır. Kabul edildi mi. */
  drop(slot: SlotIndex, x: number, y: number): boolean {
    if (this.isReplay || this.finished || this.droppedSlots.has(slot)) return false;
    const units = this.input.attacker.slots.find((s) => s.slot === slot)?.units.length ?? 0;
    const lane = this.balance.village.entryLane;
    if (units === 0 || !isValidDrop({ x, y }, lane, this.input.village, false)) return false;
    this.droppedSlots.add(slot);
    this.queued.push({ type: 'raidDrop', tick: this.lastTick + 1, slot, x, y });
    return true;
  }

  /** Sancak emri: sahadaki slota yapı veya konum hedefi. Kabul edilmezse hak düşmez. */
  order(slot: SlotIndex, target: RaidOrderTarget): boolean {
    if (this.isReplay || this.finished) return false;
    if (!orderAccepted(this.lastFrame, slot, target, this.input.village, this.ordersLeft)) {
      return false;
    }
    this.ordersUsed += 1;
    this.queued.push({ type: 'raidOrder', tick: this.lastTick + 1, slot, target });
    return true;
  }

  /** Geri çekilme: bir sonraki tick'te baskın biter, o ana kadarki ganimet korunur. */
  retreat(): boolean {
    if (this.isReplay || this.finished || this.queued.some((c) => c.type === 'raidRetreat')) {
      return false;
    }
    this.queued.push({ type: 'raidRetreat', tick: this.lastTick + 1 });
    return true;
  }

  start(): void {
    if (this.started) return;
    this.init();
    this.last = this.clock.now();
    this.accumulator = 0;
    this.schedule();
  }

  private init(): void {
    if (this.started) return;
    this.started = true;
    this.engine.init(this.input);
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
      (now - this.last) * this.rate,
      TICK_MS,
      MAX_STEPS_PER_FRAME,
    );
    this.last = now;
    this.accumulator = accumulator;
    for (let i = 0; i < steps && !this.finished; i++) this.step();
    if (this.finished) this.handle = null;
    else this.schedule();
  }

  /**
   * Kalan adımları çizmeden hemen işletir (sekme arkada kalıp baskın geride kaldıysa, süre dolmadan
   * gönderebilmek için). Kuyruktaki komutlar ilk adımda uygulanır; bitince onEnd çağrılır.
   */
  finishNow(): void {
    if (this.finished) return;
    this.init();
    this.stop();
    while (!this.finished) this.step(false);
  }

  private step(draw = true): void {
    const tick = this.lastTick + 1;
    const commands = this.replayByTick
      ? (this.replayByTick.get(tick) ?? [])
      : this.queued.map((c) => ({ ...c, tick }));
    this.queued = [];
    this.log.push(...commands);
    const frame = this.engine.step(commands);
    this.lastTick = frame.tick;
    this.lastFrame = frame;
    if (draw) {
      if (commands.length) for (const l of this.commandListeners) l(commands);
      for (const l of this.frameListeners) l(frame);
      if (frame.events.length) for (const l of this.eventListeners) l(frame.events);
    }
    if (this.engine.isFinished()) {
      this.finished = true;
      const result = this.engine.result();
      for (const l of this.endListeners) l(result);
    }
  }
}

function groupByTick(commands: readonly Command[]): Map<Tick, Command[]> {
  const byTick = new Map<Tick, Command[]>();
  for (const c of commands) {
    const list = byTick.get(c.tick);
    if (list) list.push(c);
    else byTick.set(c.tick, [c]);
  }
  return byTick;
}
