import { randomInt } from 'node:crypto';
import express, {
  type Application,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import { signToken, verifyToken } from './auth/token.js';
import type { PlayerProfile, PlayerStore, UnlockFailure, UpgradeFailure } from './db/players.js';
import {
  clientKey,
  createRateLimiter,
  RATE_LIMITS,
  type RateLimiter,
  type RateLimits,
} from './rateLimit.js';

const MAX_DEVICE_ID_LENGTH = 128;
const MAX_NAME_LENGTH = 20;

interface HttpError {
  status: number;
  code: string;
  message: string;
}

const PLAYER_NOT_FOUND: HttpError = {
  status: 401,
  code: 'unauthorized',
  message: 'Oyuncu bulunamadı, yeniden giriş yap',
};

const UNLOCK_ERRORS: Record<UnlockFailure, HttpError> = {
  unknownChampion: { status: 400, code: 'unknownChampion', message: 'Bilinmeyen şampiyon' },
  alreadyUnlocked: { status: 409, code: 'alreadyUnlocked', message: 'Şampiyon zaten açık' },
  insufficientGold: { status: 400, code: 'insufficientGold', message: 'Altın yetmiyor' },
  playerNotFound: PLAYER_NOT_FOUND,
};

const UPGRADE_ERRORS: Record<UpgradeFailure, HttpError> = {
  unknownDefense: { status: 400, code: 'unknownDefense', message: 'Bilinmeyen savunma' },
  maxLevel: { status: 409, code: 'maxLevel', message: 'Savunma azami seviyede' },
  insufficientWood: { status: 400, code: 'insufficientWood', message: 'Odun yetmiyor' },
  playerNotFound: PLAYER_NOT_FOUND,
};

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

/** İstemciye dönen profil; /auth/guest, /me ve /champions/unlock aynı biçimi kullanır. */
const toPlayerResponse = (player: PlayerProfile) => ({
  ...player,
  unlockedChampions: player.champions.map((c) => c.championId),
});

/** Bearer token'daki oyuncu; geçersizse 401 yazar ve null döner. */
function authenticate(req: Request, res: Response): string | null {
  const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
  const payload = verifyToken(token);
  if (!payload) sendError(res, 401, 'unauthorized', 'Oturum geçersiz, yeniden giriş yap');
  return payload?.playerId ?? null;
}

/** İsteği sayar; sınır aşıldıysa 429 yazar ve false döner. */
function allowRequest(limiter: RateLimiter, req: Request, res: Response): boolean {
  const retryAfter = limiter.hit(clientKey(req));
  if (retryAfter === 0) return true;
  res.set('Retry-After', String(retryAfter));
  sendError(res, 429, 'rateLimited', 'Çok fazla istek, biraz bekleyip yeniden dene');
  return false;
}

/** Uçtan önce, gövde okunmadan çalışan sınır. */
function rateLimit(limit: number): RequestHandler {
  const limiter = createRateLimiter(limit);
  return (req, res, next) => {
    if (allowRequest(limiter, req, res)) next();
  };
}

/** Colyseus'un Express uygulamasına HTTP uçlarını ekler. CORS başlıklarını Colyseus yazar (bkz. cors.ts). */
export function registerHttpRoutes(
  app: Application,
  players: PlayerStore,
  limits: RateLimits = RATE_LIMITS,
): void {
  const guestCreation = createRateLimiter(limits.guestCreate);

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
    const existing = await players.findGuest(deviceId);
    if (!existing && !allowRequest(guestCreation, req, res)) return;
    const player = existing ?? (await players.findOrCreateGuest({ deviceId, name }));
    res.json({ token: signToken(player.id), player: toPlayerResponse(player) });
  });

  app.get('/me', async (req, res) => {
    const playerId = authenticate(req, res);
    if (!playerId) return;
    const player = await players.getProfile(playerId);
    // İmza geçerli ama oyuncu silinmiş: istemci yeniden giriş yapmalı.
    if (player) res.json(toPlayerResponse(player));
    else sendError(res, 401, 'unauthorized', 'Oyuncu bulunamadı, yeniden giriş yap');
  });

  app.get('/me/village', async (req, res) => {
    const playerId = authenticate(req, res);
    if (!playerId) return;
    const village = await players.getVillage(playerId);
    if (village) res.json(village);
    else sendError(res, 401, 'unauthorized', 'Oyuncu bulunamadı, yeniden giriş yap');
  });

  app.put(
    '/me/village',
    rateLimit(limits.villageSave),
    express.json({ limit: '10kb' }),
    async (req, res) => {
      const playerId = authenticate(req, res);
      if (!playerId) return;
      const { defenses } = (req.body ?? {}) as { defenses?: unknown };
      const result = await players.saveDefenses(playerId, defenses);
      if (!result) sendError(res, 401, 'unauthorized', 'Oyuncu bulunamadı, yeniden giriş yap');
      else if (!result.ok) sendError(res, 400, 'invalidVillage', result.error);
      else res.json(result.value);
    },
  );

  app.post(
    '/me/village/upgrade',
    rateLimit(limits.villageUpgrade),
    express.json({ limit: '10kb' }),
    async (req, res) => {
      const playerId = authenticate(req, res);
      if (!playerId) return;
      const { structureId } = (req.body ?? {}) as { structureId?: unknown };
      const result =
        typeof structureId === 'string'
          ? await players.upgradeDefense(playerId, structureId)
          : ({ ok: false, error: 'unknownDefense' } as const);
      if (result.ok) {
        res.json({ player: toPlayerResponse(result.player), village: result.village });
        return;
      }
      const { status, code, message } = UPGRADE_ERRORS[result.error];
      sendError(res, status, code, message);
    },
  );

  app.post(
    '/champions/unlock',
    rateLimit(limits.championUnlock),
    express.json({ limit: '10kb' }),
    async (req, res) => {
      const playerId = authenticate(req, res);
      if (!playerId) return;
      const { championId } = (req.body ?? {}) as { championId?: unknown };
      const result =
        typeof championId === 'string'
          ? await players.unlockChampion(playerId, championId)
          : ({ ok: false, error: 'unknownChampion' } as const);
      if (result.ok) {
        res.json(toPlayerResponse(result.player));
        return;
      }
      const { status, code, message } = UNLOCK_ERRORS[result.error];
      sendError(res, status, code, message);
    },
  );

  // Express hata işleyicisini dört parametresinden tanır.
  app.use(
    ['/auth', '/me', '/champions'],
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
