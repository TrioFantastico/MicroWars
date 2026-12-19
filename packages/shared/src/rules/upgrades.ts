import type { Balance, ResourceKind } from '../balance/schema.js';

/** Bedelle yükselen tek iz savunmadır; şampiyonlar yükseltilmez, kilidi açılır (unlockCost). */
export type UpgradeTrackId = 'defense';

function assertLevel(level: number, balance: Balance): void {
  if (!Number.isInteger(level) || level < 1 || level > balance.upgrades.maxLevel) {
    throw new Error(`geçersiz seviye: ${level}`);
  }
}

/** Can ve hasar çarpanı; seviye başına toplamsal artış (seviye 1 = 1, seviye 3 = 1 + 2 * bonus). */
export function upgradeStatMultiplier(level: number, balance: Balance): number {
  assertLevel(level, balance);
  return 1 + balance.upgrades.statBonusPerLevel * (level - 1);
}

/** targetLevel'a çıkma bedeli (savunma odunla). */
export function upgradeCost(
  track: UpgradeTrackId,
  targetLevel: number,
  balance: Balance,
): { resource: ResourceKind; amount: number } {
  assertLevel(targetLevel, balance);
  const { resource, costByLevel } = balance.upgrades[track];
  const amount = costByLevel[String(targetLevel)];
  if (amount === undefined) throw new Error(`seviye ${targetLevel} için bedel yok`);
  return { resource, amount };
}
