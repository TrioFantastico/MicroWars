import type { ChampionId } from '@microwars/shared';
import { isRateLimited } from '../net/errors';
import { getDeviceId } from '../net/device';
import { SERVER_URL, serverEndpoints } from '../net/serverUrl';
import { fetchPlayer } from './api';

/** Sunucu yanıt vermezse açık şampiyon kontrolü bu süreden sonra atlanır (ms). */
const LOAD_TIMEOUT_MS = 3000;

/**
 * Açık şampiyonlar (GET /me unlockedChampions), istemcide tek yer. Köy ekranı, Menü ve Kadro
 * buradan okur. null: henüz bilinmiyor (sunucuya ulaşılamadı); o durumda kilit uygulanmaz.
 */
let unlocked: readonly ChampionId[] | null = null;
let rateLimited = false;
export const wasUnlockLoadRateLimited = (): boolean => rateLimited;

let pending: Promise<readonly ChampionId[] | null> | null = null;

export const getUnlockedChampions = (): readonly ChampionId[] | null => unlocked;

export function setUnlockedChampions(ids: readonly ChampionId[]): void {
  rateLimited = false;
  unlocked = [...ids];
}

/** Listeye bir şampiyon ekler (ör. sunucu "zaten açık" dediğinde). */
export function markUnlocked(id: ChampionId): void {
  if (unlocked && !unlocked.includes(id)) unlocked = [...unlocked, id];
}

/**
 * Listeyi sunucudan yükler; süren yükleme paylaşılır. Hata veya zaman aşımında eldeki liste
 * (yoksa null) döner, hata fırlatmaz.
 */
export function loadUnlockedChampions(
  load: () => Promise<{ unlockedChampions: readonly ChampionId[] }> = defaultLoad,
  timeoutMs: number = LOAD_TIMEOUT_MS,
): Promise<readonly ChampionId[] | null> {
  pending ??= (async () => {
    try {
      const player = await withTimeout(load(), timeoutMs);
      setUnlockedChampions(player.unlockedChampions);
    } catch (error) {
      rateLimited = isRateLimited(error);
      console.warn('açık şampiyonlar yüklenemedi', error);
    } finally {
      pending = null;
    }
    return unlocked;
  })();
  return pending;
}

/** Biliniyorsa eldeki liste, bilinmiyorsa sunucudan yükleme. */
export const ensureUnlockedChampions = (): Promise<readonly ChampionId[] | null> =>
  unlocked ? Promise.resolve(unlocked) : loadUnlockedChampions();

/** Liste bilinmiyorsa (null) hiçbir şampiyon kilitli sayılmaz. */
export const isLocked = (id: ChampionId, ids: readonly ChampionId[] | null): boolean =>
  ids !== null && !ids.includes(id);

/** Kadrodaki kilitli şampiyonlar (tekrarsız, kadro sırasıyla). */
export function lockedInSquad(
  squad: readonly (ChampionId | null)[],
  ids: readonly ChampionId[] | null,
): ChampionId[] {
  const locked = squad.filter((id): id is ChampionId => id !== null && isLocked(id, ids));
  return [...new Set(locked)];
}

/** Yalnız testler için: depoyu boşaltır. */
export function resetUnlockStore(): void {
  rateLimited = false;
  unlocked = null;
  pending = null;
}

const defaultLoad = () => fetchPlayer(serverEndpoints(SERVER_URL).http, getDeviceId());

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('zaman aşımı')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}
