import { afterEach, describe, expect, it, vi } from 'vitest';
import { RateLimitError } from '../net/errors';
import {
  wasUnlockLoadRateLimited,
  ensureUnlockedChampions,
  getUnlockedChampions,
  isLocked,
  loadUnlockedChampions,
  lockedInSquad,
  markUnlocked,
  resetUnlockStore,
  setUnlockedChampions,
} from './unlockStore';

afterEach(() => {
  resetUnlockStore();
  vi.useRealTimers();
});

describe('isLocked / lockedInSquad', () => {
  it('liste bilinmiyorsa hiçbir şampiyon kilitli değil', () => {
    expect(isLocked('dev', null)).toBe(false);
    expect(lockedInSquad(['dev', 'buyucu'], null)).toEqual([]);
  });

  it('listede olmayan kilitli; kadroda tekrarsız ve sırayla, boş slot atlanır', () => {
    const open = ['barbar', 'okcu'];
    expect(isLocked('barbar', open)).toBe(false);
    expect(isLocked('dev', open)).toBe(true);
    expect(lockedInSquad(['buyucu', 'barbar', null, 'dev', 'buyucu'], open)).toEqual([
      'buyucu',
      'dev',
    ]);
  });
});

describe('depo', () => {
  it('başta bilinmiyor; set ve markUnlocked günceller', () => {
    expect(getUnlockedChampions()).toBeNull();
    markUnlocked('dev'); // bilinmezken liste uydurulmaz
    expect(getUnlockedChampions()).toBeNull();
    setUnlockedChampions(['barbar']);
    markUnlocked('dev');
    markUnlocked('dev');
    expect(getUnlockedChampions()).toEqual(['barbar', 'dev']);
  });

  it('yükleme listeyi yazar; süren yükleme paylaşılır', async () => {
    const load = vi.fn(async () => ({ unlockedChampions: ['barbar', 'okcu'] }));
    const [a, b] = await Promise.all([loadUnlockedChampions(load), loadUnlockedChampions(load)]);
    expect(a).toEqual(['barbar', 'okcu']);
    expect(b).toEqual(['barbar', 'okcu']);
    expect(load).toHaveBeenCalledTimes(1);
    expect(getUnlockedChampions()).toEqual(['barbar', 'okcu']);
  });

  it('hata fırlatmaz, eldeki liste döner', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await loadUnlockedChampions(() => Promise.reject(new Error('ağ')))).toBeNull();
    setUnlockedChampions(['barbar']);
    expect(await loadUnlockedChampions(() => Promise.reject(new Error('ağ')))).toEqual(['barbar']);
  });

  it('zaman aşımında null döner (kontrol atlanır)', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = loadUnlockedChampions(() => new Promise(() => {}), 1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await result).toBeNull();
  });

  it('ensure bilinen listede sunucuya gitmez', async () => {
    setUnlockedChampions(['barbar']);
    expect(await ensureUnlockedChampions()).toEqual(['barbar']);
  });

  it('menüde paylaşılan yükleme hız sınırını bildirir, başarıda uyarıyı temizler', async () => {
    const load = loadUnlockedChampions(async () => {
      throw new RateLimitError();
    });
    await Promise.all([load, ensureUnlockedChampions()]);
    expect(wasUnlockLoadRateLimited()).toBe(true);
    await loadUnlockedChampions(async () => ({ unlockedChampions: ['barbar'] }));
    expect(wasUnlockLoadRateLimited()).toBe(false);
  });
});
