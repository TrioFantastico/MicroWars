import { balance, defaultPlacements, type Balance, type Team } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { validatePlacements, validateSquad } from './validate.js';

const ids = Object.keys(balance.champions);
const { slotCount, maxSameChampion } = balance.squad;
/** Her şampiyonu maxSameChampion kez kullanarak slotları doldurur. */
const validSquad = Array.from(
  { length: slotCount },
  (_, i) => ids[Math.floor(i / maxSameChampion)]!,
);

describe('validateSquad', () => {
  it('geçerli kadroyu kopyalayarak kabul eder', () => {
    const result = validateSquad(validSquad, balance);
    expect(result).toEqual({ ok: true, value: validSquad });
    if (result.ok) expect(result.value).not.toBe(validSquad);
  });

  it.each([
    ['yok', undefined],
    ['dizi değil', 'barbar'],
    ['boş', []],
    ['eksik slot', validSquad.slice(1)],
    ['fazla slot', [...validSquad, ids.at(-1)]],
    ['bilinmeyen şampiyon', [...validSquad.slice(1), 'ejderha']],
    ['prototip anahtarı', [...validSquad.slice(1), 'constructor']],
    ['metin olmayan slot', [...validSquad.slice(1), 3]],
    ['aynı şampiyon sınırı aşıyor', Array(slotCount).fill(ids[0])],
  ])('reddeder: %s', (_label, squad) => {
    expect(validateSquad(squad, balance).ok).toBe(false);
  });

  it('sınırları balance üzerinden okur', () => {
    const custom: Balance = { ...balance, squad: { slotCount: 3, maxSameChampion: 3 } };
    expect(validateSquad([ids[0], ids[0], ids[0]], custom).ok).toBe(true);
    expect(validateSquad(validSquad, custom).ok).toBe(false);
  });
});

describe('validatePlacements', () => {
  const arenaId = Object.keys(balance.arenas)[0]!;
  const arena = balance.arenas[arenaId]!;
  const halfDepth = (arena.height - arena.neutralDepth) / 2;
  const squad = validSquad.map((championId) => ({ championId }));
  const capacity = balance.champions[squad[0]!.championId]!.capacity;
  const x = arena.width / 2;
  /** Takımın yarı alanının ortası. */
  const midY = (team: Team) => (team === 0 ? arena.height - halfDepth / 2 : halfDepth / 2);
  const check = (placements: unknown, team: Team = 0) =>
    validatePlacements(placements, { squad, team, arenaId }, balance);

  it('boş ve bölünmüş yerleşimi kabul eder, fazladan alanları atar', () => {
    expect(check([])).toEqual({ ok: true, value: [] });
    const group = { slot: 0, x, y: midY(0), count: 1 };
    const rest = { ...group, x: 0, count: capacity - 1 };
    expect(check([{ ...group, hp: 999 }, rest])).toEqual({ ok: true, value: [group, rest] });
  });

  it.each([0, 1] as const)('takım %i: varsayılan yerleşim geçerlidir', (team) => {
    const placements = defaultPlacements({ squad, placements: [], team, arenaId }, balance);
    expect(check(placements, team)).toEqual({ ok: true, value: placements });
  });

  it.each([0, 1] as const)('takım %i: yarı alan sınırları dahil, dışı hariç', (team) => {
    const front = team === 0 ? arena.height - halfDepth : halfDepth;
    const back = team === 0 ? arena.height : 0;
    const outward = team === 0 ? -0.01 : 0.01;
    const at = (px: number, py: number) => check([{ slot: 0, x: px, y: py, count: 1 }], team).ok;
    expect(at(0, front)).toBe(true);
    expect(at(arena.width, back)).toBe(true);
    expect(at(x, front + outward)).toBe(false);
    expect(at(x, back - outward)).toBe(false);
    expect(at(-0.01, midY(team))).toBe(false);
    expect(at(arena.width + 0.01, midY(team))).toBe(false);
    expect(at(x, midY(team === 0 ? 1 : 0))).toBe(false);
  });

  it.each([
    ['dizi değil', { slot: 0 }],
    ['null grup', [null]],
    ['slot yok', [{ x, y: midY(0), count: 1 }]],
    ['slot aralık dışı', [{ slot: slotCount, x, y: midY(0), count: 1 }]],
    ['slot negatif', [{ slot: -1, x, y: midY(0), count: 1 }]],
    ['slot kesirli', [{ slot: 0.5, x, y: midY(0), count: 1 }]],
    ['slot metin', [{ slot: '0', x, y: midY(0), count: 1 }]],
    ['sayı sıfır', [{ slot: 0, x, y: midY(0), count: 0 }]],
    ['sayı kesirli', [{ slot: 0, x, y: midY(0), count: 1.5 }]],
    ['koordinat NaN', [{ slot: 0, x: NaN, y: midY(0), count: 1 }]],
    ['koordinat metin', [{ slot: 0, x: '1', y: midY(0), count: 1 }]],
    ['kapasite aşımı', [{ slot: 0, x, y: midY(0), count: capacity + 1 }]],
    [
      'gruplar toplamda kapasiteyi aşıyor',
      [
        { slot: 0, x, y: midY(0), count: capacity },
        { slot: 0, x, y: midY(0), count: 1 },
      ],
    ],
  ])('reddeder: %s', (_label, placements) => {
    expect(check(placements).ok).toBe(false);
  });
});
