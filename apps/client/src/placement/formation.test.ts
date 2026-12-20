import { describe, expect, it } from 'vitest';
import {
  balance,
  defaultPlacements,
  TICK_MS,
  type ChampionId,
  type MatchInput,
  type Placement,
} from '@microwars/shared';
import { createBattleEngine } from '@microwars/sim';
import { previewFormation } from './formation';

const arenaId = Object.keys(balance.arenas)[0]!;
const arena = balance.arenas[arenaId]!;
const squad: ChampionId[] = Object.keys(balance.champions).slice(0, balance.squad.slotCount);
const r = balance.battle.unitRadius;
const tickSeconds = TICK_MS / 1000;

/** Önizlemedeki tüm askerler (sim'in id sırasıyla: takım, slot, grup). */
function preview(team: 0 | 1, placements: Placement[]) {
  const defaults = defaultPlacements(
    { squad: squad.map((championId) => ({ championId })), placements, team, arenaId },
    balance,
  );
  const groups = [...placements, ...defaults].sort((a, b) => a.slot - b.slot);
  return groups.flatMap((g) =>
    previewFormation(g, g.count, team, arena, balance).map((p) => ({ ...p, slot: g.slot })),
  );
}

describe('previewFormation', () => {
  it('sim dizilişi + sim kırpması: taşan grup [r, ölçü - r] içinde kalır', () => {
    const pts = previewFormation({ x: 0.2, y: arena.height - 0.2 }, 9, 0, arena, balance);
    expect(pts).toHaveLength(9);
    for (const p of pts) {
      expect(p.x).toBeGreaterThanOrEqual(r);
      expect(p.y).toBeLessThanOrEqual(arena.height - r);
    }
    expect(pts.some((p) => p.x === r)).toBe(true);
  });

  it('yerleşim = savaşın ilk karesi (tick 1 yürüyüşü hariç): aynı sıra, aynı slot, sınırlar aynı', () => {
    // Tüm askerler yerleşik (varsayılan grup yok), gruplar birbirinden uzak: ayrışma itmez.
    // Slot 0 köşeye taşar: önizleme ve sim aynı kırpmayı uygular.
    const capacity = (slot: number) => balance.champions[squad[slot]!]!.capacity;
    const own: Placement[] = squad.map((_, slot) =>
      slot === 0
        ? { slot, x: 0.3, y: arena.height - 0.3, count: capacity(slot) }
        : {
            slot,
            x: (slot * arena.width) / squad.length,
            y: arena.height - 8,
            count: capacity(slot),
          },
    );
    const input: MatchInput = {
      seed: 1,
      arenaId,
      players: [
        { squad: squad.map((championId) => ({ championId })), placements: own },
        { squad: squad.map((championId) => ({ championId })), placements: [] },
      ],
    };
    const engine = createBattleEngine(balance);
    engine.init(input);
    const first = engine.step([]);
    const expected = [...preview(0, own), ...preview(1, [])];
    expect(first.units).toHaveLength(expected.length);
    first.units.forEach((u, i) => {
      const p = expected[i]!;
      expect(u.slot).toBe(p.slot);
      // İlk karede birim en fazla bir tick'lik yol almış olabilir (ayrışma ızgarada itmez).
      const speed = balance.champions[u.championId]!.speed;
      expect(Math.hypot(u.x - p.x, u.y - p.y)).toBeLessThanOrEqual(speed * tickSeconds + 1e-9);
    });
  });
});
