import type { AbilityId, BattleResult, SimEvent, SimFrame } from '@microwars/shared';
import type { BattleSource } from './BattleSource';

/** Sunucunun durum yayın aralığı (ms): STATE_PATCH_HZ = 10. */
const SERVER_FRAME_INTERVAL_MS = 100;

type Item =
  | { kind: 'frame'; frame: SimFrame }
  | { kind: 'events'; events: readonly SimEvent[] }
  | { kind: 'end'; result: BattleResult };

/**
 * Online savaş kaynağı. Ağ katmanı (OnlineMatch) kareleri, olayları ve sonucu push* ile verir;
 * sahne hazır olup start() çağırana kadar hepsi geliş sırasıyla tamponlanır, kaybolmaz.
 * Tek kullanımlıktır: stop() sonrası gelenler yok sayılır.
 */
export class ServerSource implements BattleSource {
  readonly frameIntervalMs = SERVER_FRAME_INTERVAL_MS;
  private readonly queue: Item[] = [];
  private frameListener?: (frame: SimFrame) => void;
  private eventsListener?: (events: readonly SimEvent[]) => void;
  private endListener?: (result: BattleResult) => void;
  private rejectedListener?: () => void;
  private running = false;
  private stopped = false;

  /** sendAbility: ağ katmanının 'ability' mesajını yollayan işlevi. */
  constructor(
    private readonly sendAbility: (abilityId: AbilityId, x: number, y: number) => void = () =>
      undefined,
  ) {}

  castAbility(abilityId: AbilityId, x: number, y: number): void {
    if (!this.stopped) this.sendAbility(abilityId, x, y);
  }

  onAbilityRejected(listener: () => void): void {
    this.rejectedListener = listener;
  }

  /** Sunucu yetenek komutunu reddetti (ağ katmanı çağırır). */
  rejectAbility(): void {
    if (this.running) this.rejectedListener?.();
  }

  start(): void {
    if (this.stopped) return;
    this.running = true;
    this.flush();
  }

  stop(): void {
    this.running = false;
    this.stopped = true;
    this.queue.length = 0;
  }

  onFrame(listener: (frame: SimFrame) => void): void {
    this.frameListener = listener;
  }

  onEvents(listener: (events: readonly SimEvent[]) => void): void {
    this.eventsListener = listener;
  }

  onEnd(listener: (result: BattleResult) => void): void {
    this.endListener = listener;
  }

  pushFrame(frame: SimFrame): void {
    this.push({ kind: 'frame', frame });
  }

  pushEvents(events: readonly SimEvent[]): void {
    if (events.length > 0) this.push({ kind: 'events', events });
  }

  pushResult(result: BattleResult): void {
    this.push({ kind: 'end', result });
  }

  private push(item: Item): void {
    if (this.stopped) return;
    this.queue.push(item);
    if (this.running) this.flush();
  }

  private flush(): void {
    while (this.running && this.queue.length > 0) {
      const item = this.queue.shift()!;
      if (item.kind === 'frame') this.frameListener?.(item.frame);
      else if (item.kind === 'events') this.eventsListener?.(item.events);
      else this.endListener?.(item.result);
    }
  }
}
