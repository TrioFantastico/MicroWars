import type { VillageLayout } from '@microwars/shared';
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
  player: PlayerSummary;
  village: VillageLayout;
}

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

async function getJson(
  httpUrl: string,
  path: string,
  token: string,
  fetchFn: typeof fetch,
): Promise<unknown> {
  const response = await fetchFn(`${httpUrl}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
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
  return { player: readPlayer(me), village: readVillage(village) };
}
