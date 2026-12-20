import { describe, expect, it } from 'vitest';
import { balance } from '@microwars/shared';
import {
  defaultSquad,
  isValidSquad,
  loadSquad,
  parseSquad,
  saveSquad,
  squadStorageKey,
} from './savedSquad';

const rules = { slotCount: 3, maxSameChampion: 2 };
const ids = ['barbar', 'okcu', 'dev', 'goblin'];

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe('kayıtlı kadro', () => {
  it('geçerlilik: slot sayısı, bilinen id, aynı şampiyon sınırı', () => {
    expect(isValidSquad(['barbar', 'barbar', 'okcu'], rules, ids)).toBe(true);
    expect(isValidSquad(['barbar', 'okcu'], rules, ids)).toBe(false);
    expect(isValidSquad(['barbar', 'okcu', 'dev', 'goblin'], rules, ids)).toBe(false);
    expect(isValidSquad(['barbar', 'barbar', 'barbar'], rules, ids)).toBe(false);
    expect(isValidSquad(['barbar', 'okcu', 'ejderha'], rules, ids)).toBe(false);
    expect(isValidSquad(['barbar', 'okcu', null], rules, ids)).toBe(false);
    expect(isValidSquad('barbar', rules, ids)).toBe(false);
  });

  it('varsayılan: ilk slotCount şampiyon', () => {
    expect(defaultSquad(rules, ids)).toEqual(['barbar', 'okcu', 'dev']);
  });

  it('varsayılan: bedelsiz şampiyonlar sırayla, döngüsel', () => {
    const five = { slotCount: 5, maxSameChampion: 2 };
    expect(defaultSquad(five, ids, ['barbar', 'okcu', 'goblin'])).toEqual([
      'barbar',
      'okcu',
      'goblin',
      'barbar',
      'okcu',
    ]);
    expect(defaultSquad(rules, ids, ['okcu', 'goblin'])).toEqual(['okcu', 'goblin', 'okcu']);
  });

  it('varsayılan: bedelsiz yoksa veya döngü aynı şampiyon sınırını aşarsa ilk slotCount', () => {
    expect(defaultSquad(rules, ids, [])).toEqual(['barbar', 'okcu', 'dev']);
    expect(defaultSquad(rules, ids, ['goblin'])).toEqual(['barbar', 'okcu', 'dev']);
  });

  it('balance: bedelsiz şampiyonlardan geçerli kadro', () => {
    const allIds = Object.keys(balance.champions);
    const free = allIds.filter((id) => balance.champions[id]?.unlockCost === 0);
    const squad = defaultSquad(balance.squad, allIds, free);
    expect(squad).toHaveLength(balance.squad.slotCount);
    expect(squad.every((id) => free.includes(id))).toBe(true);
    expect(isValidSquad(squad, balance.squad, allIds)).toBe(true);
  });

  it('kayıtlı kadro bedelsiz varsayılandan etkilenmez', () => {
    expect(parseSquad('["goblin","goblin","dev"]', rules, ids, ['okcu'])).toEqual([
      'goblin',
      'goblin',
      'dev',
    ]);
    expect(parseSquad(null, rules, ids, ['okcu', 'goblin'])).toEqual(['okcu', 'goblin', 'okcu']);
    expect(loadSquad(null, 'k', rules, ids, ['okcu', 'goblin'])).toEqual([
      'okcu',
      'goblin',
      'okcu',
    ]);
  });

  it('kayıt yoksa, bozuksa veya geçersizse varsayılan', () => {
    const fallback = ['barbar', 'okcu', 'dev'];
    expect(parseSquad(null, rules, ids)).toEqual(fallback);
    expect(parseSquad('{bozuk', rules, ids)).toEqual(fallback);
    expect(parseSquad('["goblin"]', rules, ids)).toEqual(fallback);
    expect(parseSquad('["goblin","goblin","dev"]', rules, ids)).toEqual([
      'goblin',
      'goblin',
      'dev',
    ]);
  });

  it('kaydeder ve geri yükler; eksik kadro kaydedilmez', () => {
    const store = memoryStore();
    expect(saveSquad(store, 'k', ['dev', null, 'okcu'], rules, ids)).toBe(false);
    expect(store.data.size).toBe(0);
    expect(saveSquad(store, 'k', ['dev', 'goblin', 'okcu'], rules, ids)).toBe(true);
    expect(loadSquad(store, 'k', rules, ids)).toEqual(['dev', 'goblin', 'okcu']);
  });

  it('depolama yoksa veya hata verirse varsayılan; kayıt yine başarılı sayılır', () => {
    const broken = {
      getItem: () => {
        throw new Error('gizli mod');
      },
      setItem: () => {
        throw new Error('gizli mod');
      },
    };
    expect(loadSquad(null, 'k', rules, ids)).toEqual(['barbar', 'okcu', 'dev']);
    expect(loadSquad(broken, 'k', rules, ids)).toEqual(['barbar', 'okcu', 'dev']);
    expect(saveSquad(broken, 'k', ['dev', 'goblin', 'okcu'], rules, ids)).toBe(true);
  });

  it('geliştirmede ?device ayrı anahtar', () => {
    expect(squadStorageKey('?device=2', true)).toBe('microwars.squad.2');
    expect(squadStorageKey('?device=2', false)).toBe('microwars.squad');
    expect(squadStorageKey('', true)).toBe('microwars.squad');
  });
});
