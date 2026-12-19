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
}

export function championStats(balance: Balance, championId: ChampionId): UnitStats {
  const stats = balance.champions[championId];
  if (!stats) throw new Error(`bilinmeyen şampiyon: ${championId}`);
  return stats;
}

/**
 * MatchInput'tan birimleri oluşturur. Oyuncu yerleşimleri + kalanlar için defaultPlacements.
 * Id sırası: takım 0 sonra takım 1, her takımda slot sırası, slot içinde grup sırası.
 * Gruptaki askerler grup noktasında ortalanmış, 2·unitRadius aralıklı ızgaraya açılır. Izgaranın
 * ilk sırası takım 0 için üstte (y küçük), takım 1 için altta: aynalı kadrolar id sırasında da aynalı olur.
 */
export function createUnits(input: MatchInput, balance: Balance): BattleUnit[] {
  const spacing = balance.battle.unitRadius * 2;
  const units: BattleUnit[] = [];

  input.players.forEach((player, teamIndex) => {
    const team = teamIndex as Team;
    const rowDirection = team === 0 ? 1 : -1;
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

      const cols = Math.ceil(Math.sqrt(count));
      const rows = Math.ceil(count / cols);
      for (let i = 0; i < count; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        units.push({
          id: units.length + 1,
          team,
          slot: group.slot,
          championId: squadSlot.championId,
          stats,
          x: group.x + (col - (cols - 1) / 2) * spacing,
          y: group.y + rowDirection * (row - (rows - 1) / 2) * spacing,
          hp: stats.hp,
          state: 'idle',
          cooldown: 0,
        });
      }
    }
  });

  return units;
}
