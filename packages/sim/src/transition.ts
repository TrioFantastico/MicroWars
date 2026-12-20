import { applyLevel, type TransitionFn, type UnitHealth } from '@microwars/shared';
import { championStats } from './battle/units.js';

/**
 * Geçiş (yalnız kazanan): sağ kalanlar eksik canlarının `healMissingHpRatio` kadarını iyileştirir;
 * her slotta ölenlerin `reviveDeadRatio` kadarı (aşağı yuvarlanır) azami canın `reviveHpRatio`
 * katıyla döner ve ayrıca iyileşmez. Seviye taşınır. Girdi değiştirilmez.
 */
export const transition: TransitionFn = (result, balance) => {
  const { healMissingHpRatio, reviveDeadRatio, reviveHpRatio } = balance.transition;
  const team = result.winner;
  return {
    team,
    slots: result.slots[team].map((slot) => {
      const healed: UnitHealth[] = slot.survivors.map(({ hp, maxHp }) => ({
        hp: hp + (maxHp - hp) * healMissingHpRatio,
        maxHp,
      }));
      const revived = Math.floor(slot.dead * reviveDeadRatio);
      const maxHp = applyLevel(championStats(balance, slot.championId), slot.level, balance).hp;
      const returned: UnitHealth[] = Array.from({ length: revived }, () => ({
        hp: maxHp * reviveHpRatio,
        maxHp,
      }));
      return {
        slot: slot.slot,
        championId: slot.championId,
        level: slot.level,
        units: [...healed, ...returned],
        revived,
      };
    }),
  };
};
