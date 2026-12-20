import { describe, expect, it } from 'vitest';
import { serverEndpoints } from './serverUrl';

describe('serverEndpoints', () => {
  it('ws → http, yerel adres', () => {
    expect(serverEndpoints('ws://localhost:2567')).toEqual({
      http: 'http://localhost:2567',
      ws: 'ws://localhost:2567',
    });
  });

  it('wss tünel adresi güvenli kalır, sondaki / temizlenir', () => {
    expect(serverEndpoints('wss://ad.trycloudflare.com/')).toEqual({
      http: 'https://ad.trycloudflare.com',
      ws: 'wss://ad.trycloudflare.com',
    });
  });

  it('http(s) verilirse de iki biçim üretilir', () => {
    expect(serverEndpoints('https://a.b//').ws).toBe('wss://a.b');
    expect(serverEndpoints('HTTP://a:1').ws).toBe('ws://a:1');
  });

  it('şemasız adres hata verir', () => {
    expect(() => serverEndpoints('localhost:2567')).toThrow();
  });
});
