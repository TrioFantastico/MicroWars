import { request } from 'node:http';
import { createServer, type AddressInfo } from 'node:net';
import { matchMaker, Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { restrictOrigins } from './cors.js';

const GAME = 'https://oyun.example.com';
const APP = 'https://localhost';
const STRANGER = 'https://baska.example.com';

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

describe('restrictOrigins', () => {
  const originalGetCorsHeaders = matchMaker.controller.getCorsHeaders;
  let server: Server;
  let port: number;

  beforeAll(async () => {
    port = await freePort();
    server = new Server({
      greet: false,
      gracefullyShutdown: false,
      transport: new WebSocketTransport({ beforeUpgrade: restrictOrigins([GAME, APP]) }),
      express: (app) => {
        app.get('/health', (_req, res) => {
          res.json({ status: 'ok' });
        });
      },
    });
    await server.listen(port);
  });

  afterAll(async () => {
    await server.gracefullyShutdown(false);
    matchMaker.controller.getCorsHeaders = originalGetCorsHeaders;
  });

  async function allowedOrigin(path: string, method: string, origin?: string) {
    const headers: Record<string, string> = origin ? { origin } : {};
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers });
    return res.headers.get('access-control-allow-origin');
  }

  /** WebSocket el sıkışmasının HTTP durumu: 101 kabul, 403 ret. */
  const upgradeStatus = (origin?: string) =>
    new Promise<number | undefined>((resolve, reject) => {
      const req = request({
        host: '127.0.0.1',
        port,
        headers: {
          connection: 'Upgrade',
          upgrade: 'websocket',
          'sec-websocket-version': '13',
          'sec-websocket-key': Buffer.alloc(16).toString('base64'),
          ...(origin && { origin }),
        },
      });
      req.on('upgrade', (res, socket) => {
        socket.destroy();
        resolve(res.statusCode);
      });
      req.on('response', (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', reject);
      req.end();
    });

  it.each([
    ['/health', 'GET'],
    ['/health', 'OPTIONS'],
    ['/matchmake/joinById/yok', 'OPTIONS'],
    ['/matchmake/joinById/yok', 'POST'],
  ])('%s %s: yalnız izinli adrese CORS izni verir', async (path, method) => {
    expect(await allowedOrigin(path, method, GAME)).toBe(GAME);
    expect(await allowedOrigin(path, method, APP)).toBe(APP);
    expect(await allowedOrigin(path, method, STRANGER)).toBe(GAME);
  });

  it('WebSocket: izinsiz adres 403 alır, izinli ve Origin yollamayan bağlanır', async () => {
    expect(await upgradeStatus(STRANGER)).toBe(403);
    expect(await upgradeStatus(GAME)).toBe(101);
    expect(await upgradeStatus(APP)).toBe(101);
    expect(await upgradeStatus()).toBe(101);
  });

  it('Origin yollamayan sağlık denetimi çalışır', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    expect(res.status).toBe(200);
  });
});
