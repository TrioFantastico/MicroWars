import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

const TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

export interface TokenPayload {
  playerId: string;
  /** Son geçerlilik anı (epoch saniye). */
  exp: number;
}

export interface TokenOptions {
  secret?: string;
  /** Epoch ms; testler için. */
  now?: number;
}

function hmac(body: string, secret: string): Buffer {
  if (!secret) throw new Error('SESSION_SECRET tanımlı değil (.env.example dosyasına bak)');
  return createHmac('sha256', secret).update(body).digest();
}

/** Oturum token'ı üretir: base64url(JSON yük) + "." + base64url(HMAC-SHA256). */
export function signToken(playerId: string, options: TokenOptions = {}): string {
  const { secret = config.sessionSecret, now = Date.now() } = options;
  const payload: TokenPayload = { playerId, exp: Math.floor(now / 1000) + TOKEN_TTL_SECONDS };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${hmac(body, secret).toString('base64url')}`;
}

/** Token'ın tek doğrulama noktası (HTTP ve Colyseus onAuth). Geçersiz veya süresi dolmuşsa null. */
export function verifyToken(token: unknown, options: TokenOptions = {}): TokenPayload | null {
  const { secret = config.sessionSecret, now = Date.now() } = options;
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, signature] = parts as [string, string];

  const expected = hmac(body, secret);
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  // İmza doğru: yükü bu sunucu üretti.
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as TokenPayload;
  return payload.exp * 1000 > now ? payload : null;
}
