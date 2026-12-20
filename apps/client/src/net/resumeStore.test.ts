import { describe, expect, it } from 'vitest';
import {
  clearResume,
  loadMemory,
  loadToken,
  resumeKeys,
  saveMemory,
  saveToken,
} from './resumeStore';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const keys = resumeKeys('', false);

describe('resumeKeys', () => {
  it('geliştirmede ?device ayrı anahtar verir, yayında vermez', () => {
    expect(resumeKeys('?device=2', true)).toEqual({
      token: 'microwars.reconnect.2',
      memory: 'microwars.match.2',
    });
    expect(resumeKeys('?device=2', false)).toEqual(keys);
  });
});

describe('token', () => {
  it('kaydedilir, okunur, temizlenince yok olur', () => {
    const s = memoryStorage();
    expect(loadToken(s, keys)).toBeNull();
    saveToken(s, keys, 'room:abc');
    expect(loadToken(s, keys)).toBe('room:abc');
    saveToken(s, keys, 'room:def');
    expect(loadToken(s, keys)).toBe('room:def');
    saveMemory(s, keys, { roomId: 'room', placements: [], abilityUsed: 1 });
    clearResume(s, keys);
    expect(s.data.size).toBe(0);
  });

  it('depolama yoksa veya hata verirse sessiz kalır', () => {
    expect(loadToken(null, keys)).toBeNull();
    const broken = {
      getItem: () => {
        throw new Error('x');
      },
      setItem: () => {
        throw new Error('x');
      },
      removeItem: () => {
        throw new Error('x');
      },
    };
    expect(() => saveToken(broken, keys, 't')).not.toThrow();
    expect(loadToken(broken, keys)).toBeNull();
    expect(() => clearResume(broken, keys)).not.toThrow();
  });
});

describe('maç hafızası', () => {
  const placements = [{ slot: 0, x: 3, y: 30, count: 4 }];

  it('aynı oda için geri gelir', () => {
    const s = memoryStorage();
    saveMemory(s, keys, { roomId: 'r1', placements, abilityUsed: 1 });
    expect(loadMemory(s, keys, 'r1')).toEqual({ roomId: 'r1', placements, abilityUsed: 1 });
    saveMemory(s, keys, { roomId: 'r1', placements, abilityUsed: 1, quick: true });
    expect(loadMemory(s, keys, 'r1').quick).toBe(true);
  });

  it('başka odanın hafızası boş döner', () => {
    const s = memoryStorage();
    saveMemory(s, keys, { roomId: 'r1', placements, abilityUsed: 2 });
    expect(loadMemory(s, keys, 'r2')).toEqual({ roomId: 'r2', placements: [], abilityUsed: 0 });
  });

  it('bozuk kayıt ve geçersiz alanlar ayıklanır', () => {
    const s = memoryStorage();
    s.setItem(keys.memory, '{bozuk');
    expect(loadMemory(s, keys, 'r1').placements).toEqual([]);
    s.setItem(
      keys.memory,
      JSON.stringify({
        roomId: 'r1',
        placements: [...placements, { slot: 'a' }, null],
        abilityUsed: -3,
      }),
    );
    expect(loadMemory(s, keys, 'r1')).toEqual({ roomId: 'r1', placements, abilityUsed: 0 });
  });
});
