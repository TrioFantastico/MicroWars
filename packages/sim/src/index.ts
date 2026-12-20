// Deterministik simülasyon motoru. Ekran ve ağ kodu içermez.
// Motorlar @microwars/shared içindeki SimEngine arayüzünü uygular (Blok 1-2, parça A).
export { createRng, type Rng } from './rng.js';
export { stableHash } from './hash.js';
export { groupFormation, type Point } from './spatial.js';
export { createBattleEngine } from './battle/engine.js';
export {
  validatePlacements,
  validateSquad,
  validateVillage,
  type ValidationResult,
  type VillageContext,
} from './validate.js';
export { runBattle, type BattleRun } from './battle/run.js';
export { transition } from './transition.js';
export { createRaidEngine } from './raid/engine.js';
export { runRaid, type RaidRun } from './raid/run.js';
