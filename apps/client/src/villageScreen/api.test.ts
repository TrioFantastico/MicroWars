import { describe, expect, it, vi } from 'vitest';
import { HTTP_TOO_MANY_REQUESTS } from '../net/errors';
import type { VillageLayout } from '@microwars/shared';
import {
  fetchPlayer,
  fetchVillageScreen,
  postUnlock,
  postUpgrade,
  putVillage,
  requestJson,
  saveVillage,
  unlockChampion,
  upgradeDefense,
} from './api';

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

type Routes = Record<string, (init?: RequestInit) => Response>;

function fakeFetch(routes: Routes) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const route = routes[path];
    if (!route) throw new Error(`beklenmeyen istek: ${path}`);
    return route(init);
  });
}

const asFetch = (f: ReturnType<typeof fakeFetch>) => f as unknown as typeof fetch;
const authOf = (init?: RequestInit) => new Headers(init?.headers).get('Authorization');
const BODY = { defenses: [{ id: 'okcu_kulesi_1', type: 'okcu_kulesi', x: 17, y: 7 }] };
const serverError = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status });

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
      token: 'tok',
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

describe('requestJson', () => {
  it('PUT gövdeyi JSON ve token ile yollar', async () => {
    const fetchFn = fakeFetch({ '/x': () => Response.json({ a: 1 }) });
    const result = await requestJson(
      'http://h',
      '/x',
      'tok',
      { method: 'PUT', body: { b: 2 } },
      asFetch(fetchFn),
    );
    expect(result).toEqual({ ok: true, body: { a: 1 } });
    const init = (fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.method).toBe('PUT');
    expect(init.body).toBe('{"b":2}');
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBe('Bearer tok');
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('hata gövdesini { code, message } olarak döndürür', async () => {
    const fetchFn = fakeFetch({ '/x': () => serverError(400, 'invalidVillage', 'çakışıyor') });
    expect(await requestJson('http://h', '/x', 't', {}, asFetch(fetchFn))).toEqual({
      ok: false,
      status: 400,
      error: { code: 'invalidVillage', message: 'çakışıyor' },
    });
  });

  it('biçimsiz hata gövdesinde code http olur', async () => {
    const fetchFn = fakeFetch({ '/x': () => new Response('oops', { status: 500 }) });
    expect(await requestJson('http://h', '/x', 't', {}, asFetch(fetchFn))).toEqual({
      ok: false,
      status: 500,
      error: { code: 'http', message: 'HTTP 500' },
    });
  });
});

describe('putVillage', () => {
  it('200 yanıtında güncel köyü döndürür', async () => {
    const fetchFn = fakeFetch({ '/me/village': () => Response.json(VILLAGE) });
    expect(await putVillage('http://h', 't', BODY, asFetch(fetchFn))).toEqual({
      ok: true,
      village: VILLAGE,
    });
  });

  it('beklenmeyen 200 gövdesinde fırlatır', async () => {
    const fetchFn = fakeFetch({ '/me/village': () => Response.json({}) });
    await expect(putVillage('http://h', 't', BODY, asFetch(fetchFn))).rejects.toThrow(
      '/me/village',
    );
  });
});

describe('saveVillage', () => {
  it('401 gelince misafir girişini yenileyip bir kez tekrar dener', async () => {
    const fetchFn = fakeFetch({
      '/auth/guest': () => Response.json({ token: 'yeni', player: { id: 'p', name: 'M' } }),
      '/me/village': (init) =>
        authOf(init) === 'Bearer yeni'
          ? Response.json(VILLAGE)
          : serverError(401, 'unauthorized', 'oturum'),
    });
    const saved = await saveVillage('http://h', 'd', 'eski', BODY, asFetch(fetchFn));
    expect(saved).toEqual({ token: 'yeni', result: { ok: true, village: VILLAGE } });
  });

  it('ikinci 401 de sonuç olarak döner (sonsuz döngü yok)', async () => {
    const fetchFn = fakeFetch({
      '/auth/guest': () => Response.json({ token: 'yeni', player: { id: 'p', name: 'M' } }),
      '/me/village': () => serverError(401, 'unauthorized', 'oturum'),
    });
    const saved = await saveVillage('http://h', 'd', 'eski', BODY, asFetch(fetchFn));
    expect(saved.result).toMatchObject({ ok: false, status: 401 });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('400 tekrar denenmez, sunucu mesajı döner', async () => {
    const fetchFn = fakeFetch({
      '/me/village': () => serverError(400, 'invalidVillage', 'Yapılar çakışıyor'),
    });
    const saved = await saveVillage('http://h', 'd', 'tok', BODY, asFetch(fetchFn));
    expect(saved).toEqual({
      token: 'tok',
      result: {
        ok: false,
        status: 400,
        error: { code: 'invalidVillage', message: 'Yapılar çakışıyor' },
      },
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe('postUpgrade', () => {
  const UPGRADED = { player: { ...PLAYER, wood: 5 }, village: VILLAGE };

  it('structureId POST gövdesinde gider, 200 yanıtında profil ve köy döner', async () => {
    const fetchFn = fakeFetch({ '/me/village/upgrade': () => Response.json(UPGRADED) });
    expect(await postUpgrade('http://h', 't', 'okcu_kulesi_1', asFetch(fetchFn))).toEqual({
      ok: true,
      player: { gold: 120, wood: 5, unlockedChampions: ['barbar'] },
      village: VILLAGE,
    });
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ structureId: 'okcu_kulesi_1' });
  });

  it('hata kodu ve durumu döner', async () => {
    const fetchFn = fakeFetch({
      '/me/village/upgrade': () => serverError(409, 'maxLevel', 'Savunma azami seviyede'),
    });
    expect(await postUpgrade('http://h', 't', 'x', asFetch(fetchFn))).toEqual({
      ok: false,
      status: 409,
      error: { code: 'maxLevel', message: 'Savunma azami seviyede' },
    });
  });

  it('beklenmeyen 200 gövdesinde fırlatır', async () => {
    const fetchFn = fakeFetch({ '/me/village/upgrade': () => Response.json({ village: VILLAGE }) });
    await expect(postUpgrade('http://h', 't', 'x', asFetch(fetchFn))).rejects.toThrow('/me');
  });
});

describe('upgradeDefense', () => {
  it('401 gelince misafir girişini yenileyip bir kez tekrar dener', async () => {
    const fetchFn = fakeFetch({
      '/auth/guest': () => Response.json({ token: 'yeni', player: { id: 'p', name: 'M' } }),
      '/me/village/upgrade': (init) =>
        authOf(init) === 'Bearer yeni'
          ? Response.json({ player: PLAYER, village: VILLAGE })
          : serverError(401, 'unauthorized', 'oturum'),
    });
    const upgraded = await upgradeDefense('http://h', 'd', 'eski', 'x', asFetch(fetchFn));
    expect(upgraded.token).toBe('yeni');
    expect(upgraded.result).toMatchObject({ ok: true, village: VILLAGE });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('400 tekrar denenmez', async () => {
    const fetchFn = fakeFetch({
      '/me/village/upgrade': () => serverError(400, 'insufficientWood', 'Odun yetmiyor'),
    });
    const upgraded = await upgradeDefense('http://h', 'd', 'tok', 'x', asFetch(fetchFn));
    expect(upgraded).toMatchObject({ token: 'tok', result: { ok: false, status: 400 } });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe('fetchPlayer', () => {
  it('misafir girişinden sonra /me token ile istenir, profil özeti döner', async () => {
    const fetchFn = fakeFetch(okRoutes());
    expect(await fetchPlayer('http://h', 'd', asFetch(fetchFn))).toEqual({
      gold: 120,
      wood: 45,
      unlockedChampions: ['barbar'],
    });
    const [, init] = fetchFn.mock.calls[1] as unknown as [string, RequestInit];
    expect(authOf(init)).toBe('Bearer tok');
  });

  it('HTTP hatasında fırlatır', async () => {
    const fetchFn = fakeFetch(okRoutes({ '/me': () => new Response(null, { status: 500 }) }));
    await expect(fetchPlayer('http://h', 'd', asFetch(fetchFn))).rejects.toThrow('/me');
  });
});

describe('postUnlock', () => {
  it('championId POST gövdesinde gider, 200 yanıtında güncel profil döner', async () => {
    const unlocked = { ...PLAYER, gold: 20, unlockedChampions: ['barbar', 'dev'] };
    const fetchFn = fakeFetch({ '/champions/unlock': () => Response.json(unlocked) });
    expect(await postUnlock('http://h', 't', 'dev', asFetch(fetchFn))).toEqual({
      ok: true,
      player: { gold: 20, wood: 45, unlockedChampions: ['barbar', 'dev'] },
    });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://h/champions/unlock');
    expect(init.method).toBe('POST');
    expect(authOf(init)).toBe('Bearer t');
    expect(JSON.parse(init.body as string)).toEqual({ championId: 'dev' });
  });

  it('hata kodu ve durumu döner', async () => {
    const fetchFn = fakeFetch({
      '/champions/unlock': () => serverError(409, 'alreadyUnlocked', 'Zaten açık'),
    });
    expect(await postUnlock('http://h', 't', 'dev', asFetch(fetchFn))).toEqual({
      ok: false,
      status: 409,
      error: { code: 'alreadyUnlocked', message: 'Zaten açık' },
    });
  });

  it('beklenmeyen 200 gövdesinde fırlatır', async () => {
    const fetchFn = fakeFetch({ '/champions/unlock': () => Response.json({ player: PLAYER }) });
    await expect(postUnlock('http://h', 't', 'dev', asFetch(fetchFn))).rejects.toThrow('/me');
  });
});

describe('unlockChampion', () => {
  it('401 gelince misafir girişini yenileyip bir kez tekrar dener', async () => {
    const fetchFn = fakeFetch({
      '/auth/guest': () => Response.json({ token: 'yeni', player: { id: 'p', name: 'M' } }),
      '/champions/unlock': (init) =>
        authOf(init) === 'Bearer yeni'
          ? Response.json(PLAYER)
          : serverError(401, 'unauthorized', 'oturum'),
    });
    const unlocked = await unlockChampion('http://h', 'd', 'eski', 'dev', asFetch(fetchFn));
    expect(unlocked.token).toBe('yeni');
    expect(unlocked.result).toMatchObject({ ok: true });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('400 tekrar denenmez', async () => {
    const fetchFn = fakeFetch({
      '/champions/unlock': () => serverError(400, 'insufficientGold', 'Altın yetmiyor'),
    });
    const unlocked = await unlockChampion('http://h', 'd', 'tok', 'dev', asFetch(fetchFn));
    expect(unlocked).toMatchObject({ token: 'tok', result: { ok: false, status: 400 } });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe.each(['sunucu gövdesiyle', 'gövdesiz'])('hız sınırı (%s)', (scenario) => {
  const status = HTTP_TOO_MANY_REQUESTS;
  const limited = () =>
    scenario === 'gövdesiz'
      ? new Response(null, { status })
      : serverError(status, 'rateLimited', 'Çok fazla istek, biraz bekleyip yeniden dene');
  const error = { code: 'rateLimited', message: 'Çok hızlı denedin, birkaç saniye bekle.' };

  it('menü profilini yüklerken uyarır', async () => {
    const fetchFn = asFetch(fakeFetch(okRoutes({ '/me': limited })));
    await expect(fetchPlayer('http://h', 'd', fetchFn)).rejects.toMatchObject(error);
  });

  it.each(['/me', '/me/village'])('köy yüklenirken %s hatasını iletir', async (path) => {
    const fetchFn = asFetch(fakeFetch(okRoutes({ [path]: limited })));
    await expect(fetchVillageScreen('http://h', 'd', fetchFn)).rejects.toMatchObject(error);
  });

  it('oturum yenilenirken hız sınırını iletir', async () => {
    const fetchFn = fakeFetch({
      '/me/village': () => new Response(null, { status: 401 }),
      '/auth/guest': limited,
    });
    await expect(saveVillage('http://h', 'd', 'tok', BODY, asFetch(fetchFn))).rejects.toMatchObject(
      error,
    );
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('kayıt, yükseltme ve kilit açmada yeniden giriş yapmadan uyarır', async () => {
    const fetchFn = fakeFetch({
      '/me/village': limited,
      '/me/village/upgrade': limited,
      '/champions/unlock': limited,
    });
    const args = ['http://h', 'd', 'tok'] as const;
    const expected = { result: { ok: false, status, error } };
    expect(await saveVillage(...args, BODY, asFetch(fetchFn))).toMatchObject(expected);
    expect(await upgradeDefense(...args, 'id', asFetch(fetchFn))).toMatchObject(expected);
    expect(await unlockChampion(...args, 'dev', asFetch(fetchFn))).toMatchObject(expected);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });
});
