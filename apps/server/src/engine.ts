import type { BattleEngineFactory, RaidEngineFactory } from '@microwars/shared';
import { createBattleEngine, createRaidEngine } from '@microwars/sim';

/** Motorlar yalnızca burada seçilir; sunucunun geri kalanı shared'daki motor arayüzlerini bilir. */
export const createEngine: BattleEngineFactory = (balance) => createBattleEngine(balance);

export const createRaid: RaidEngineFactory = (balance) => createRaidEngine(balance);
