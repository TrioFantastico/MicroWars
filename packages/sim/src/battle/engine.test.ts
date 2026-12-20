import { describe, expect, it } from 'vitest';
import { balance, type MatchInput, type Placement, type PlayerSetup } from '@microwars/shared';
import { runBattle } from './run.js';

const squad = ['barbar', 'okcu', 'dev'].map((championId) => ({ championId }));

const arena = balance.arenas['acik_ova']!;
const cx = arena.width / 2;
/** Takım 0 yarısının ön sınırı (alt yarı, y büyük). */
const front = (arena.height + arena.neutralDepth) / 2;

/** Takım 0 yerleşimi; takım 1 bunun y ekseninde (arena ortası) aynası. */
const team0Placements: Placement[] = [
  ...Array.from({ length: 10 }, (_, k) => ({ slot: 0, x: cx - 4.5 + k, y: front + 1.5, count: 1 })),
  ...Array.from({ length: 6 }, (_, k) => ({ slot: 1, x: cx - 2.5 + k, y: front + 5.5, count: 1 })),
  { slot: 2, x: cx - 1, y: front + 0.5, count: 1 },
  { slot: 2, x: cx + 1, y: front + 0.5, count: 1 },
];

function mirrored(placements: Placement[]): Placement[] {
  return placements.map((p) => ({ ...p, y: arena.height - p.y }));
}

function survivorsByTick(input: MatchInput) {
  const { result, frames } = runBattle(balance, input);
  const alive = frames.map((f) =>
    [0, 1].map((team) => f.units.filter((u) => u.team === team && u.state !== 'dead').length),
  );
  return { result, alive };
}

function expectSymmetric(players: readonly [PlayerSetup, PlayerSetup]) {
  const { result, alive } = survivorsByTick({ seed: 1, arenaId: 'acik_ova', players });
  alive.forEach(([a, b]) => expect(a).toBe(b));
  const counts = result.slots.map((slots) => slots.map((s) => s.startCount - s.dead));
  expect(counts[0]).toEqual(counts[1]);
}

describe('eşzamanlı tick', () => {
  it('aynalı konumlu ayna maç her tick iki takımda aynı sağ kalan sayısını verir', () => {
    expectSymmetric([
      { squad, placements: team0Placements },
      { squad, placements: mirrored(team0Placements) },
    ]);
  });

  it('varsayılan yerleşimli ayna maç da simetriktir', () => {
    expectSymmetric([
      { squad, placements: [] },
      { squad, placements: [] },
    ]);
  });
});
