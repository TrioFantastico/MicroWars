import type { AbilityId, BattleResult, SimEvent, SimFrame } from '@microwars/shared';

/**
 * Savaş verisinin kaynağı. BattleScene yalnızca bunu bilir: yerelde LocalSimSource,
 * online'da ServerSource (PR 5) takılır. Kurallar kaynağın arkasında; istemci hesaplamaz.
 */
export interface BattleSource {
  /** Ardışık iki kare arasındaki süre (ms): yerel 50, sunucu 100. Çizim gecikmesi buna göre. */
  readonly frameIntervalMs: number;
  start(): void;
  stop(): void;
  onFrame(listener: (frame: SimFrame) => void): void;
  /** Olaylar kendi tick'leriyle gelir; çizim o tick'e ulaşınca oynatılır. */
  onEvents(listener: (events: readonly SimEvent[]) => void): void;
  onEnd(listener: (result: BattleResult) => void): void;
  /** Yetenek komutu; x, y arena dünya koordinatı. Kabul edilirse 'cast' olayı gelir. */
  castAbility(abilityId: AbilityId, x: number, y: number): void;
  /** Komut reddedildi (yalnızca sunucu; sim sessizce yok sayar). */
  onAbilityRejected(listener: () => void): void;
}
