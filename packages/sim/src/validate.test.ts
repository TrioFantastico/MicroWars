import {
  balance,
  createDefaultVillage,
  defaultPlacements,
  type Balance,
  type Team,
  type VillageLayout,
  type VillageStructure,
} from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { validatePlacements, validateSquad, validateVillage } from './validate.js';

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

describe('validateVillage', () => {
  const cfg = balance.village;
  const owned = (b: Balance = balance) =>
    Object.fromEntries(b.village.defaultDefenses.map((d) => [d.id, 1]));
  const village = (b: Balance = balance): VillageLayout => createDefaultVillage(b);
  const sizeOf = (type: string, b: Balance = balance) =>
    (b.defenses[type] ?? b.buildings[type])!.size;
  const find = (v: VillageLayout, id: string): VillageStructure =>
    v.structures.find((s) => s.id === id)!;
  const [tower, second, barricade] = cfg.defaultDefenses.map((d) => d.id) as [
    string,
    string,
    string,
  ];
  const check = (v: unknown, b: Balance = balance) =>
    validateVillage(v, { ownedLevels: owned(b) }, b);
  const errorOf = (v: unknown, b: Balance = balance) => {
    const r = check(v, b);
    return r.ok ? undefined : r.error;
  };
  /** Varsayılan köyde verilen savunmayı (x, y)'ye taşır. */
  const moved = (id: string, x: number, y: number, b: Balance = balance) => {
    const v = village(b);
    Object.assign(find(v, id), { x, y });
    return v;
  };

  it('varsayılan köy geçer; sonuç temizlenmiş kopyadır', () => {
    const v = village();
    (v.structures[0] as unknown as Record<string, unknown>).extra = 1;
    const r = check(v);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toEqual(village());
      expect(r.value.structures[0]).not.toBe(v.structures[0]);
    }
  });

  it('köy dışı: kenara değen geçer, taşan reddedilir (dört yön)', () => {
    const type = find(village(), tower).type;
    const { w, h } = sizeOf(type);
    const free = { x: cfg.width - w / 2, y: cfg.height - h / 2 };
    expect(check(moved(tower, free.x, free.y)).ok).toBe(true);
    expect(errorOf(moved(tower, free.x + 0.1, free.y))).toMatch(/köy alanı dışında/);
    expect(errorOf(moved(tower, free.x, free.y + 0.1))).toMatch(/köy alanı dışında/);
    expect(check(moved(tower, free.x, h / 2)).ok).toBe(true);
    expect(errorOf(moved(tower, free.x, h / 2 - 0.1))).toMatch(/köy alanı dışında/);
    // Sol kenar: giriş şeridi minX 0'da olduğundan şerit kuralı da tutar; şeridi daraltıp ölçeriz.
    const b = patched((x) => (x.village.entryLane = { minX: 0, maxX: 0 }));
    expect(check(moved(tower, w / 2, free.y, b), b).ok).toBe(true);
    expect(errorOf(moved(tower, w / 2 - 0.1, free.y, b), b)).toMatch(/köy alanı dışında/);
  });

  it("giriş şeridi: sol kenar maxX'e değebilir, şeride giremez", () => {
    const { w } = sizeOf(find(village(), barricade).type);
    const y = find(village(), barricade).y;
    expect(check(moved(barricade, cfg.entryLane.maxX + w / 2, y)).ok).toBe(true);
    expect(errorOf(moved(barricade, cfg.entryLane.maxX + w / 2 - 0.1, y))).toMatch(/giriş şeridi/);
  });

  it('savunmalar birbiriyle ve sabit binalarla çakışamaz; kenar teması serbest', () => {
    const a = find(village(), second);
    const { w } = sizeOf(a.type);
    const tw = sizeOf(find(village(), tower).type).w;
    const touching = a.x - w / 2 - tw / 2; // ikinci kulenin soluna bitişik

    expect(check(moved(tower, touching, a.y)).ok).toBe(true);
    expect(errorOf(moved(tower, touching + 0.1, a.y))).toMatch(/çakışıyor/);

    const hall = find(village(), 'belediye');
    expect(errorOf(moved(tower, hall.x, hall.y))).toMatch(/çakışıyor: belediye/);
  });

  it('kare olmayan boyut (1x3): genişlik ve yükseklik ayrı uygulanır', () => {
    const b = patched((x) => (x.defenses[find(village(), barricade).type]!.size = { w: 1, h: 3 }));
    const hall = find(village(b), 'belediye');
    const hallSize = sizeOf('belediye', b);
    const hallLeft = hall.x - hallSize.w / 2;
    const secondRight = hallLeft - 1; // ikinci kule belediyenin solunda, arada 1 birim boşluk
    /** İkinci kuleyi boşluğu bırakacak yere, barikatı (bx, belediye hizası)'na koyar. */
    const gap = (bx: number, bal: Balance) => {
      const v = village(bal);
      const s = find(v, second);
      Object.assign(s, { x: secondRight - sizeOf(s.type, bal).w / 2, y: hall.y });
      Object.assign(find(v, barricade), { x: bx, y: hall.y });
      return v;
    };
    // 1 genişlik aradaki boşluğa tam sığar (iki yana değer); 2x2 olsaydı çakışırdı.
    expect(check(gap(secondRight + 0.5, b), b).ok).toBe(true);
    expect(errorOf(gap(secondRight + 0.4, b), b)).toMatch(/çakışıyor/);
    expect(errorOf(gap(secondRight + 0.5, balance))).toMatch(/çakışıyor/);
    // Üst kenar yükseklikle (3) ölçülür, genişlikle (1) değil.
    const x = find(village(b), barricade).x;
    expect(check(moved(barricade, x, 1.5, b), b).ok).toBe(true);
    expect(errorOf(moved(barricade, x, 1.4, b), b)).toMatch(/köy alanı dışında/);
  });

  it('tür başına sayı sınırı ve bilinmeyen tür', () => {
    const v = village();
    const t = find(v, tower);
    const max = cfg.maxDefenses[t.type]!;
    expect(v.structures.filter((s) => s.type === t.type)).toHaveLength(max);
    v.structures.push({ ...t, id: 'okcu_kulesi_extra', x: t.x, y: t.y + 5 });
    const ownedWithExtra = { ...owned(), okcu_kulesi_extra: 1 };
    const r = validateVillage(v, { ownedLevels: ownedWithExtra }, balance);
    expect(r.ok ? '' : r.error).toMatch(new RegExp(`en fazla ${max} tane`));
    const b = patched((x) => (x.village.maxDefenses[t.type] = max + 1));
    expect(validateVillage(v, { ownedLevels: ownedWithExtra }, b).ok).toBe(true);

    const unknown = village();
    find(unknown, tower).type = 'kale';
    expect(errorOf(unknown)).toMatch(/bilinmeyen yapı türü/);
  });

  it('sınırı 0 olan savunma türü (havan) köyde olamaz', () => {
    const v = village();
    find(v, second).type = 'havan';
    expect(cfg.maxDefenses['havan']).toBe(0);
    expect(errorOf(v)).toBe('havan en fazla 0 tane');
    const b = patched((x) => (x.village.maxDefenses['havan'] = 1));
    expect(check(v, b).ok).toBe(true);
  });

  it('seviye kayıttaki seviyeyi aşamaz; kayıtta olmayan savunma reddedilir', () => {
    const v = village();
    find(v, tower).level = 2;
    expect(errorOf(v)).toMatch(/seviyesi en fazla 1/);
    expect(validateVillage(v, { ownedLevels: { ...owned(), [tower]: 2 } }, balance).ok).toBe(true);
    expect(validateVillage(v, { ownedLevels: { ...owned(), [tower]: 3 } }, balance).ok).toBe(true);
    find(v, tower).level = 1.5;
    expect(errorOf(v)).toMatch(/geçersiz seviye/);
    const rest = Object.fromEntries(Object.entries(owned()).filter(([id]) => id !== second));
    expect(validateVillage(village(), { ownedLevels: rest }, balance)).toEqual({
      ok: false,
      error: `sahip olunmayan savunma: ${second}`,
    });
  });

  it('sabit binalar yerinden oynatılamaz, eksik olamaz', () => {
    const hall = find(village(), 'belediye');
    expect(errorOf(moved('belediye', hall.x + 1, hall.y))).toMatch(/yerinden oynatılamaz/);
    const swapped = village();
    find(swapped, 'belediye').type = 'oduncu';
    expect(errorOf(swapped)).toMatch(/yerinden oynatılamaz/);
    const missing = village();
    missing.structures = missing.structures.filter((s) => s.id !== 'oduncu');
    expect(errorOf(missing)).toMatch(/sabit bina eksik: oduncu/);
  });

  it('bozuk girdi', () => {
    expect(errorOf(null)).toMatch(/köy bekleniyor/);
    expect(errorOf({})).toMatch(/yapı listesi/);
    const dup = village();
    dup.structures.push({ ...dup.structures[0]! });
    expect(errorOf(dup)).toMatch(/yinelenen/);
    expect(errorOf(moved(tower, Number.NaN, 5))).toMatch(/geçersiz konum/);
  });
});

/** balance'ın derin kopyası, patch uygulanmış. */
function patched(patch: (b: Balance) => void): Balance {
  const b = JSON.parse(JSON.stringify(balance)) as Balance;
  patch(b);
  return b;
}
