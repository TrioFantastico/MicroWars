import { describe, expect, it } from 'vitest';
import { balance, secondsToTicks, type Balance } from '@microwars/shared';
import { stableHash } from '../hash.js';
import { damageEvents, frozen, match, play, testBalance, type Spawn } from './testing.js';

const ARENA = balance.arenas['acik_ova']!;
const CX = ARENA.width / 2;
const CY = ARENA.height / 2;

const guard = balance.champions['kalkanci']!;
const trait = guard.traits.find((t) => t.kind === 'guardAllies')!;
const RADIUS = trait.radius;

/** Kalkancı (id 1) bütün arenaya yetişir: ilk vuruşu seçtiği hedefi gösterir. */
function guardBalance(): Balance {
  return testBalance((b) => {
    frozen(b);
    b.champions['kalkanci']!.range = ARENA.width + ARENA.height;
  });
}

const kalkanci: Spawn = { championId: 'kalkanci', x: CX, y: CY + 3 };
const okcu = (x: number, y: number): Spawn => ({ championId: 'okcu', x, y });
const dev = (x: number, y: number): Spawn => ({ championId: 'dev', x, y });

function targets(allies: Spawn[], enemies: Spawn[], b = guardBalance(), ticks = 1) {
  return damageEvents(play(b, match([kalkanci, ...allies], enemies), [], ticks))
    .filter((e) => e.sourceId === 1)
    .map((e) => e.targetId);
}

describe('guardAllies: koruma hedeflemesi', () => {
  it('kendisine en yakın yerine, yakındaki dostuna en yakın düşmanı seçer', () => {
    // Düşman 3 kalkancıya, düşman 4 okçuya daha yakın.
    const enemies = [dev(CX - 1, CY - 2), dev(CX + 5, CY - 2)];
    expect(targets([okcu(CX + 3.5, CY + 3)], enemies)).toEqual([4]);
  });

  it('mesafe, yakındaki dostların en yakınına ölçülür', () => {
    // Okçu 2'ye en yakın düşman 4 (5 birim), okçu 3'e en yakın düşman 5 (4 birim).
    const allies = [okcu(CX - 3, CY + 3), okcu(CX + 3, CY + 2)];
    expect(targets(allies, [dev(CX - 3, CY - 2), dev(CX + 3, CY - 2)])).toEqual([5]);
  });

  it('dost tam radius sınırındayken sayılır, dışındayken sayılmaz', () => {
    const enemies = [dev(CX, CY - 2), dev(CX + RADIUS + 1, CY - 2)];
    expect(targets([okcu(CX + RADIUS, CY + 3)], enemies)).toEqual([4]);
    expect(targets([okcu(CX + RADIUS + 0.1, CY + 3)], enemies)).toEqual([3]);
  });
});

describe('guardAllies: en yakın düşmana dönüş', () => {
  it('yalnızken en yakın düşmanı seçer (kendisi dost sayılmaz)', () => {
    expect(targets([], [dev(CX + 6, CY - 2), dev(CX, CY - 2)])).toEqual([3]);
  });

  it('korunan dost ölünce en yakın düşmana döner', () => {
    const b = guardBalance();
    b.champions['okcu']!.hp = 1;
    // Düşman okçu (id 4) ilk tick'te okçu 2'yi öldürür.
    const enemies = [dev(CX - 1, CY - 2), okcu(CX + 4, CY - 2)];
    b.champions['kalkanci']!.damage = 0.1;
    const seen = targets([okcu(CX + 4, CY + 3)], enemies, b, secondsToTicks(3));
    expect(seen.slice(0, 2)).toEqual([4, 3]);
  });
});

describe('guardAllies: eşitlik', () => {
  it('eşit mesafede küçük id kazanır, kalkancıya yakınlık bakılmaz', () => {
    // İkisi de okçuya eşit uzaklıkta; büyük id'li düşman 4 kalkancıya daha yakın.
    const ally = okcu(CX + 3, CY + 3);
    expect(targets([ally], [dev(CX + 5, CY - 2), dev(CX + 1, CY - 2)])).toEqual([3]);
  });

  it('EPSILON altındaki fark eşitlik sayılır, üstündeki sayılmaz', () => {
    const ally = okcu(CX, CY + 2);
    const near = dev(CX + 1, CY - 2);
    expect(targets([ally], [dev(CX - 1, CY - 2 - 1e-12), near])).toEqual([3]);
    expect(targets([ally], [dev(CX - 1, CY - 2 - 1e-3), near])).toEqual([4]);
  });
});

describe('guardAllies: determinizm', () => {
  const squad = ['kalkanci', 'okcu', 'kalkanci', 'buyucu', 'barbar'].map((championId) => ({
    championId,
  }));
  const run = (b: Balance) =>
    stableHash(
      play(
        b,
        {
          seed: 7,
          arenaId: 'acik_ova',
          players: [
            { squad, placements: [] },
            { squad: [...squad].reverse(), placements: [] },
          ],
        },
        [],
        secondsToTicks(balance.timings.battleMaxSeconds),
      ),
    );

  it("gerçek balance ile tam maç iki kez aynı hash'i verir ve koruma sonucu değiştirir", () => {
    const plain = JSON.parse(JSON.stringify(balance)) as Balance;
    plain.champions['kalkanci']!.traits = [];
    expect(run(balance)).toBe(run(balance));
    expect(run(balance)).not.toBe(run(plain));
  });
});
