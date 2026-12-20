import { isRateLimited, RateLimitError } from './errors';

/** Misafir girişi yanıtı (sunucu /auth/guest); istemci yalnızca token'ı kullanır. */
export interface GuestLogin {
  token: string;
  player: { id: string; name: string };
}

/**
 * POST /auth/guest { deviceId } → { token, player }. `httpUrl`: serverEndpoints().http.
 * Ağ hatası fetch'ten aynen fırlar.
 */
export async function guestLogin(
  httpUrl: string,
  deviceId: string,
  fetchFn: typeof fetch = fetch,
): Promise<GuestLogin> {
  const response = await fetchFn(`${httpUrl}/auth/guest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId }),
  });
  if (!response.ok) {
    if (isRateLimited(response) || isRateLimited(await response.json().catch(() => null))) {
      throw new RateLimitError();
    }
    throw new Error(`misafir girişi başarısız: HTTP ${response.status}`);
  }
  const body = (await response.json()) as Partial<GuestLogin>;
  if (typeof body.token !== 'string' || !body.player) {
    throw new Error('misafir girişi: beklenmeyen yanıt');
  }
  return body as GuestLogin;
}
