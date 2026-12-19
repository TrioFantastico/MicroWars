import { randomInt } from 'node:crypto';
import express, { type Application, type NextFunction, type Request, type Response } from 'express';
import { signToken, verifyToken } from './auth/token.js';
import type { PlayerStore } from './db/players.js';

const MAX_DEVICE_ID_LENGTH = 128;
const MAX_NAME_LENGTH = 20;

function sendError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message } });
}

/** Boş olmayan ve sınırı aşmayan metni kırpıp döner, değilse null. */
function readText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text.length > 0 && text.length <= maxLength ? text : null;
}

const randomGuestName = (): string => `Misafir-${randomInt(1000, 10000)}`;

/** Bearer token'daki oyuncu; geçersizse 401 yazar ve null döner. */
function authenticate(req: Request, res: Response): string | null {
  const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
  const payload = verifyToken(token);
  if (!payload) sendError(res, 401, 'unauthorized', 'Oturum geçersiz, yeniden giriş yap');
  return payload?.playerId ?? null;
}

/** Colyseus'un Express uygulamasına HTTP uçlarını ekler. CORS başlıklarını Colyseus yazar. */
export function registerHttpRoutes(app: Application, players: PlayerStore): void {
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/auth/guest', express.json({ limit: '10kb' }), async (req, res) => {
    const body = (req.body ?? {}) as { deviceId?: unknown; name?: unknown };
    const deviceId = readText(body.deviceId, MAX_DEVICE_ID_LENGTH);
    if (!deviceId) {
      sendError(res, 400, 'invalidDeviceId', 'deviceId zorunlu');
      return;
    }
    const name = body.name === undefined ? randomGuestName() : readText(body.name, MAX_NAME_LENGTH);
    if (!name) {
      sendError(res, 400, 'invalidName', `Ad 1-${MAX_NAME_LENGTH} karakter olmalı`);
      return;
    }
    const player = await players.findOrCreateGuest({ deviceId, name });
    res.json({ token: signToken(player.id), player });
  });

  app.get('/me', async (req, res) => {
    const playerId = authenticate(req, res);
    if (!playerId) return;
    const player = await players.getProfile(playerId);
    // İmza geçerli ama oyuncu silinmiş: istemci yeniden giriş yapmalı.
    if (player) res.json(player);
    else sendError(res, 401, 'unauthorized', 'Oyuncu bulunamadı, yeniden giriş yap');
  });

  app.get('/me/village', async (req, res) => {
    const playerId = authenticate(req, res);
    if (!playerId) return;
    const village = await players.getVillage(playerId);
    if (village) res.json(village);
    else sendError(res, 401, 'unauthorized', 'Oyuncu bulunamadı, yeniden giriş yap');
  });

  // Express hata işleyicisini dört parametresinden tanır.
  app.use(
    ['/auth', '/me'],
    (error: { status?: number }, _req: Request, res: Response, next: NextFunction) => {
      if (res.headersSent) {
        next(error);
        return;
      }
      const status = error.status ?? 500;
      if (status < 500) {
        sendError(res, status, 'badRequest', 'İstek gövdesi okunamadı');
        return;
      }
      console.error(error);
      sendError(res, 500, 'internal', 'Sunucu hatası');
    },
  );
}
