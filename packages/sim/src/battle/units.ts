import {
  applyLevel,
  defaultPlacements,
  type Balance,
  type ChampionId,
  type MatchInput,
  type SlotIndex,
  type Team,
  type UnitState,
  type UnitStats,
} from '@microwars/shared';
import { groupFormation } from '../spatial.js';
import { createUnitMemory, type UnitMemory } from './skills.js';

export interface BattleUnit {
  id: number;
  team: Team;
  slot: SlotIndex;
  championId: ChampionId;
  /** Seviye uygulanmış istatistikler; azami can stats.hp. */
  stats: UnitStats;
  x: number;
  y: number;
  hp: number;
  state: UnitState;
  /** Sonraki saldırıya kalan tick. */
  cooldown: number;
  /** Yalnız birimin kendi özellikleri okur ve yazar. */
  memory: UnitMemory;
}

export function championStats(balance: Balance, championId: ChampionId): UnitStats {
  const stats = balance.champions[championId];
  if (!stats) throw new Error(`bilinmeyen şampiyon: ${championId}`);
  return stats;
}

/**
 * MatchInput'tan birimleri oluşturur. Oyuncu yerleşimleri + kalanlar için defaultPlacements.
 * Id sırası: takım 0 sonra takım 1, her takımda slot sırası, slot içinde grup sırası.
 * Gruptaki askerler groupFormation ile dizilir (takım 1 ızgarası y'de ters açılır):
 * aynalı kadrolar id sırasında da aynalı olur.
 */
export function createUnits(input: MatchInput, balance: Balance): BattleUnit[] {
  const units: BattleUnit[] = [];

  input.players.forEach((player, teamIndex) => {
    const team = teamIndex as Team;
    const defaults = defaultPlacements(
      { squad: player.squad, placements: player.placements, team, arenaId: input.arenaId },
      balance,
    );
    // sort kararlıdır: aynı slotta önce oyuncu grupları, sonra varsayılan grup.
    const groups = [...player.placements, ...defaults].sort((a, b) => a.slot - b.slot);
    const createdBySlot = new Map<SlotIndex, number>();

    for (const group of groups) {
      const squadSlot = player.squad[group.slot];
      if (!squadSlot) continue;
      const stats = applyLevel(
        championStats(balance, squadSlot.championId),
        squadSlot.level,
        balance,
      );
      const created = createdBySlot.get(group.slot) ?? 0;
      const count = Math.max(0, Math.min(Math.floor(group.count), stats.capacity - created));
      if (count === 0) continue;
      createdBySlot.set(group.slot, created + count);

      for (const { x, y } of groupFormation(group, count, team, balance)) {
        units.push({
          id: units.length + 1,
          team,
          slot: group.slot,
          championId: squadSlot.championId,
          stats,
          x,
          y,
          hp: stats.hp,
          state: 'idle',
          cooldown: 0,
          memory: createUnitMemory(),
        });
      }
    }
  });

  return units;
}
