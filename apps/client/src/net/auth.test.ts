import { describe, expect, it, vi } from 'vitest';
import { guestLogin } from './auth';

describe('auth', () => {
  it('POST /auth/guest { deviceId } gönderir, token döner', async () => {
    const fetchFn = vi.fn(async () =>
      Response.json({ token: 't', player: { id: 'p', name: 'Misafir' } }),
    );
    const login = await guestLogin('http://h:1', 'dev-1', fetchFn as unknown as typeof fetch);
    expect(login.token).toBe('t');
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://h:1/auth/guest');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ deviceId: 'dev-1' });
  });

  it('HTTP hatasında fırlatır', async () => {
    const fetchFn = async () => new Response('{}', { status: 500 });
    await expect(guestLogin('http://h', 'd', fetchFn as typeof fetch)).rejects.toThrow();
  });
});
