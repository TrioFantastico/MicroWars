import type { Balance, DefenseStats, UnitStats } from '../balance/schema.js';
import type { Level } from '../types/sim.js';
import { upgradeStatMultiplier } from './upgrades.js';

/**
 * Seviyeyi istatistiklere uygular: can ve hasar balance.upgrades çarpanıyla büyür, diğer
 * değerler aynı kalır. Şampiyon (damage) ve savunma (attack.damage) için çalışır. Saf ve
 * deterministik (yalnızca *). level verilmezse 1; geçersiz seviye hata fırlatır.
 */
export function applyLevel<T extends UnitStats | DefenseStats>(
  stats: T,
  level: Level | undefined,
  balance: Balance,
): T {
  const multiplier = upgradeStatMultiplier(level ?? 1, balance);
  const scaled: UnitStats | DefenseStats =
    'damage' in stats
      ? { ...stats, hp: stats.hp * multiplier, damage: stats.damage * multiplier }
      : {
          ...stats,
          hp: stats.hp * multiplier,
          ...(stats.attack && {
            attack: { ...stats.attack, damage: stats.attack.damage * multiplier },
          }),
        };
  return scaled as T;
}
