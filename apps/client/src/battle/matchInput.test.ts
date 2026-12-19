import { describe, expect, it } from 'vitest';
import { buildLocalMatchInput } from './matchInput';

const base = {
  seed: 7,
  arenaId: 'acik_ova',
  squad: ['barbar'],
  placements: [{ slot: 0, x: 5, y: 20, count: 3 }],
  opponentSquad: ['okcu'],
};

describe('buildLocalMatchInput', () => {
  it('takım 0: kendi oyuncu ilk sırada, rakip yerleşimi boş', () => {
    const input = buildLocalMatchInput({ ...base, team: 0 });
    expect(input.players[0]).toEqual({
      squad: [{ championId: 'barbar' }],
      placements: base.placements,
    });
    expect(input.players[1]).toEqual({ squad: [{ championId: 'okcu' }], placements: [] });
    expect(input).toMatchObject({ seed: 7, arenaId: 'acik_ova' });
  });

  it('takım 1: kendi oyuncu ikinci sırada', () => {
    const input = buildLocalMatchInput({ ...base, team: 1 });
    expect(input.players[1].squad).toEqual([{ championId: 'barbar' }]);
    expect(input.players[0].placements).toEqual([]);
  });
});
