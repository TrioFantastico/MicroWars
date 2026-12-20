import type { VillageLayout } from '@microwars/shared';
import {
  HTTP_TOO_MANY_REQUESTS,
  isRateLimited,
  NET_ERROR_TEXT,
  RateLimitError,
} from '../net/errors';
import { guestLogin } from '../net/auth';

/**
 * GET /me yanıtının Köy ekranının kullandığı kısmı. Tip shared'da yok (sunucuda PlayerProfile);
 * kullanıcı kararıyla istemcide yerel tutulur.
 */
export interface PlayerSummary {
  gold: number;
  wood: number;
  unlockedChampions: string[];
}

export interface VillageScreenData {
  /** Misafir girişinin token'ı; kayıt isteklerinde kullanılır. */
  token: string;
  player: PlayerSummary;
  village: VillageLayout;
}

/** Sunucunun hata gövdesi: { error: { code, message } }. */
export interface ApiError {
  code: string;
  message: string;
}

export type ApiResult =
  { ok: true; body: unknown } | { ok: false; status: number; error: ApiError };

export interface RequestOptions {
  method?: 'GET' | 'PUT' | 'POST';
  /** JSON'a çevrilip gönderilir. */
  body?: unknown;
}

/** PUT /me/village gövdesi: tüm savunmalar (seviyesiz), sabit binalar yok. */
export interface PutVillageBody {
  defenses: { id: string; type: string; x: number; y: number }[];
}

export type PutVillageResult =
  { ok: true; village: VillageLayout } | { ok: false; status: number; error: ApiError };

export type UpgradeResult =
  | { ok: true; player: PlayerSummary; village: VillageLayout }
  | { ok: false; status: number; error: ApiError };

export type UnlockResult =
  { ok: true; player: PlayerSummary } | { ok: false; status: number; error: ApiError };

const HTTP_UNAUTHORIZED = 401;

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function readPlayer(body: unknown): PlayerSummary {
  if (
    !isRecord(body) ||
    !isNumber(body.gold) ||
    !isNumber(body.wood) ||
    !Array.isArray(body.unlockedChampions) ||
    !body.unlockedChampions.every((c) => typeof c === 'string')
  ) {
    throw new Error('/me: beklenmeyen yanıt');
  }
  return { gold: body.gold, wood: body.wood, unlockedChampions: body.unlockedChampions };
}

/** Biçim denetimi; köy kuralları sunucuda doğrulanmış olarak gelir. */
function readVillage(body: unknown): VillageLayout {
  if (
    !isRecord(body) ||
    !isNumber(body.width) ||
    !isNumber(body.height) ||
    !Array.isArray(body.structures) ||
    !body.structures.every(
      (s) =>
        isRecord(s) &&
        typeof s.id === 'string' &&
        typeof s.type === 'string' &&
        isNumber(s.x) &&
        isNumber(s.y),
    )
  ) {
    throw new Error('/me/village: beklenmeyen yanıt');
  }
  return body as unknown as VillageLayout;
}

function readError(body: unknown, status: number): ApiError {
  if (status === HTTP_TOO_MANY_REQUESTS || isRateLimited(body)) {
    return { code: 'rateLimited', message: NET_ERROR_TEXT.rateLimited };
  }
  const error = isRecord(body) ? body.error : undefined;
  if (isRecord(error) && typeof error.code === 'string' && typeof error.message === 'string') {
    return { code: error.code, message: error.message };
  }
  return { code: 'http', message: `HTTP ${status}` };
}

/**
 * Token'lı JSON isteği. Başarıda gövde, HTTP hatasında durum + { code, message } döner (gövde
 * beklenen biçimde değilse code 'http'). Ağ hatası fetch'ten aynen fırlar.
 */
export async function requestJson(
  httpUrl: string,
  path: string,
  token: string,
  { method = 'GET', body }: RequestOptions = {},
  fetchFn: typeof fetch = fetch,
): Promise<ApiResult> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetchFn(`${httpUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.ok) return { ok: true, body: await response.json() };
  const errorBody: unknown = await response.json().catch(() => undefined);
  return { ok: false, status: response.status, error: readError(errorBody, response.status) };
}

async function getJson(
  httpUrl: string,
  path: string,
  token: string,
  fetchFn: typeof fetch,
): Promise<unknown> {
  const result = await requestJson(httpUrl, path, token, {}, fetchFn);
  if (!result.ok && isRateLimited(result.error)) throw new RateLimitError();
  if (!result.ok) throw new Error(`${path}: HTTP ${result.status}`);
  return result.body;
}

/**
 * Misafir kimliğiyle giriş, ardından GET /me ve GET /me/village. `httpUrl`: serverEndpoints().http.
 * Ağ hatası, HTTP hatası veya beklenmeyen yanıtta fırlatır.
 */
export async function fetchVillageScreen(
  httpUrl: string,
  deviceId: string,
  fetchFn: typeof fetch = fetch,
): Promise<VillageScreenData> {
  const { token } = await guestLogin(httpUrl, deviceId, fetchFn);
  const [me, village] = await Promise.all([
    getJson(httpUrl, '/me', token, fetchFn),
    getJson(httpUrl, '/me/village', token, fetchFn),
  ]);
  return { token, player: readPlayer(me), village: readVillage(village) };
}

/** Misafir kimliğiyle giriş, ardından GET /me. Ağ hatası, HTTP hatası veya beklenmeyen yanıtta fırlatır. */
export async function fetchPlayer(
  httpUrl: string,
  deviceId: string,
  fetchFn: typeof fetch = fetch,
): Promise<PlayerSummary> {
  const { token } = await guestLogin(httpUrl, deviceId, fetchFn);
  return readPlayer(await getJson(httpUrl, '/me', token, fetchFn));
}

/** PUT /me/village. 200'de güncel köy; 4xx/5xx'te durum + sunucu hatası. Beklenmeyen 200 gövdesinde fırlatır. */
export async function putVillage(
  httpUrl: string,
  token: string,
  body: PutVillageBody,
  fetchFn: typeof fetch = fetch,
): Promise<PutVillageResult> {
  const result = await requestJson(httpUrl, '/me/village', token, { method: 'PUT', body }, fetchFn);
  if (!result.ok) return result;
  return { ok: true, village: readVillage(result.body) };
}

/**
 * POST /me/village/upgrade. 200'de güncel profil ve köy; 4xx/5xx'te durum + sunucu hatası.
 * Beklenmeyen 200 gövdesinde fırlatır. Her çağrı bir seviye yükseltir: çift gönderimi çağıran önler.
 */
export async function postUpgrade(
  httpUrl: string,
  token: string,
  structureId: string,
  fetchFn: typeof fetch = fetch,
): Promise<UpgradeResult> {
  const result = await requestJson(
    httpUrl,
    '/me/village/upgrade',
    token,
    { method: 'POST', body: { structureId } },
    fetchFn,
  );
  if (!result.ok) return result;
  const body = isRecord(result.body) ? result.body : {};
  return { ok: true, player: readPlayer(body.player), village: readVillage(body.village) };
}

/**
 * POST /champions/unlock. 200'de güncel profil (sarmalsız); 4xx/5xx'te durum + sunucu hatası.
 * Beklenmeyen 200 gövdesinde fırlatır.
 */
export async function postUnlock(
  httpUrl: string,
  token: string,
  championId: string,
  fetchFn: typeof fetch = fetch,
): Promise<UnlockResult> {
  const result = await requestJson(
    httpUrl,
    '/champions/unlock',
    token,
    { method: 'POST', body: { championId } },
    fetchFn,
  );
  if (!result.ok) return result;
  return { ok: true, player: readPlayer(result.body) };
}

/**
 * İsteği yapar; 401'de misafir girişini yenileyip bir kez daha dener. Dönen token sonraki
 * isteklerde kullanılır (yenilendiyse yenisi).
 */
async function withGuestRetry<T extends { ok: true } | { ok: false; status: number }>(
  httpUrl: string,
  deviceId: string,
  token: string,
  call: (token: string) => Promise<T>,
  fetchFn: typeof fetch,
): Promise<{ token: string; result: T }> {
  const first = await call(token);
  if (first.ok || first.status !== HTTP_UNAUTHORIZED) return { token, result: first };
  const login = await guestLogin(httpUrl, deviceId, fetchFn);
  return { token: login.token, result: await call(login.token) };
}

/** Köyü kaydeder; 401'de misafir girişini yenileyip bir kez daha dener. */
export function saveVillage(
  httpUrl: string,
  deviceId: string,
  token: string,
  body: PutVillageBody,
  fetchFn: typeof fetch = fetch,
): Promise<{ token: string; result: PutVillageResult }> {
  return withGuestRetry(
    httpUrl,
    deviceId,
    token,
    (t) => putVillage(httpUrl, t, body, fetchFn),
    fetchFn,
  );
}

/** Savunmayı bir seviye yükseltir; 401'de misafir girişini yenileyip bir kez daha dener. */
export function upgradeDefense(
  httpUrl: string,
  deviceId: string,
  token: string,
  structureId: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ token: string; result: UpgradeResult }> {
  return withGuestRetry(
    httpUrl,
    deviceId,
    token,
    (t) => postUpgrade(httpUrl, t, structureId, fetchFn),
    fetchFn,
  );
}

/** Şampiyon kilidini açar; 401'de misafir girişini yenileyip bir kez daha dener. */
export function unlockChampion(
  httpUrl: string,
  deviceId: string,
  token: string,
  championId: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ token: string; result: UnlockResult }> {
  return withGuestRetry(
    httpUrl,
    deviceId,
    token,
    (t) => postUnlock(httpUrl, t, championId, fetchFn),
    fetchFn,
  );
}
