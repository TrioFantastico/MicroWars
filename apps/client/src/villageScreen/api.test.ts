import { describe, expect, it, vi } from 'vitest';
import type { VillageLayout } from '@microwars/shared';
import { fetchVillageScreen } from './api';

const VILLAGE: VillageLayout = {
  width: 20,
  height: 20,
  structures: [{ id: 'belediye', type: 'belediye', x: 10, y: 10 }],
};
const PLAYER = {
  id: 'p',
  name: 'Misafir-1234',
  gold: 120,
  wood: 45,
  champions: [{ championId: 'barbar', level: 1 }],
  unlockedChampions: ['barbar'],
};

type Routes = Record<string, () => Response>;

function fakeFetch(routes: Routes) {
  return vi.fn(async (url: string) => {
    const path = new URL(url).pathname;
    const route = routes[path];
    if (!route) throw new Error(`beklenmeyen istek: ${path}`);
    return route();
  });
}

const okRoutes = (overrides: Routes = {}): Routes => ({
  '/auth/guest': () => Response.json({ token: 'tok', player: { id: 'p', name: 'Misafir' } }),
  '/me': () => Response.json(PLAYER),
  '/me/village': () => Response.json(VILLAGE),
  ...overrides,
});

describe('fetchVillageScreen', () => {
  it('misafir girişinden sonra /me ve /me/village token ile istenir', async () => {
    const fetchFn = fakeFetch(okRoutes());
    const data = await fetchVillageScreen(
      'http://h:1',
      'dev-1',
      fetchFn as unknown as typeof fetch,
    );

    expect(data).toEqual({
      player: { gold: 120, wood: 45, unlockedChampions: ['barbar'] },
      village: VILLAGE,
    });
    const calls = fetchFn.mock.calls as unknown as [string, RequestInit | undefined][];
    for (const path of ['/me', '/me/village']) {
      const call = calls.find(([url]) => url === `http://h:1${path}`);
      expect(new Headers(call?.[1]?.headers).get('Authorization')).toBe('Bearer tok');
    }
  });

  it('HTTP hatasında fırlatır', async () => {
    const fetchFn = fakeFetch(okRoutes({ '/me': () => new Response('{}', { status: 401 }) }));
    await expect(
      fetchVillageScreen('http://h', 'd', fetchFn as unknown as typeof fetch),
    ).rejects.toThrow('HTTP 401');
  });

  it('beklenmeyen /me yanıtında fırlatır', async () => {
    const fetchFn = fakeFetch(okRoutes({ '/me': () => Response.json({ gold: '5' }) }));
    await expect(
      fetchVillageScreen('http://h', 'd', fetchFn as unknown as typeof fetch),
    ).rejects.toThrow('/me');
  });

  it('beklenmeyen /me/village yanıtında fırlatır', async () => {
    const fetchFn = fakeFetch(okRoutes({ '/me/village': () => Response.json({ width: 20 }) }));
    await expect(
      fetchVillageScreen('http://h', 'd', fetchFn as unknown as typeof fetch),
    ).rejects.toThrow('/me/village');
  });

  it('ağ hatası aynen fırlar', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(
      fetchVillageScreen('http://h', 'd', fetchFn as unknown as typeof fetch),
    ).rejects.toThrow('Failed to fetch');
  });
});
