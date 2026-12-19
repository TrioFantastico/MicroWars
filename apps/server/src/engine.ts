import type { BattleEngineFactory } from '@microwars/shared';
import { createBattleEngine } from '@microwars/sim';

/** Meydan savaşı motoru yalnızca burada seçilir; sunucunun geri kalanı BattleEngine arayüzünü bilir. */
export const createEngine: BattleEngineFactory = (balance) => createBattleEngine(balance);
