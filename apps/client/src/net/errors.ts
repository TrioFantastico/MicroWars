/** Kullanıcıya gösterilen bağlantı hataları. */
export type NetErrorKind =
  | 'unreachable'
  | 'roomUnavailable'
  | 'invalidSquad'
  | 'disconnected'
  | 'rateLimited'
  | 'noOpponent';

export const NET_ERROR_TEXT: Record<NetErrorKind, string> = {
  rateLimited: 'Çok hızlı denedin, birkaç saniye bekle.',
  unreachable: 'Sunucuya ulaşılamadı.',
  roomUnavailable: 'Oda bulunamadı veya dolu.',
  invalidSquad: 'Kadro geçersiz.',
  disconnected: 'Bağlantı koptu.',
  noOpponent: 'Rakip bulunamadı.',
};

/**
 * Oyun sırasında sunucunun 'error' mesajı → oyuncuya kısa uyarı (null: sessiz).
 * invalidPlacement: önceki geçerli yerleşim kalır. alreadyReady: hazır geri alınmaz, tekrarı önemsiz.
 */
export function serverErrorNotice(code: string): string | null {
  if (code === 'invalidPlacement') return 'Yerleşim geçersiz; önceki yerleşim geçerli.';
  return null;
}

/** Yetenek komutunun reddi (MatchRoom.handleAbility): biçim geçersiz veya savaş dışında. */
const ABILITY_REJECTION_CODES: ReadonlySet<string> = new Set(['invalidAbility', 'wrongPhase']);

/** Bu hata bekleyen yetenek butonunu geri açar mı? */
export function isAbilityRejection(code: string): boolean {
  return ABILITY_REJECTION_CODES.has(code);
}

/** Colyseus ErrorCode (shared-types): oda kimliği geçersiz/kilitli, rezervasyon süresi doldu, sunucu hatası. */
const ROOM_UNAVAILABLE_CODES: ReadonlySet<number> = new Set([522, 524]);
const APPLICATION_ERROR = 526;
/** MatchRoom.onAuth kadro reddi bu önekle başlar. */
const INVALID_SQUAD_PREFIX = 'Geçersiz kadro';
/** Koltuk ayrılırken oda doldu (SeatReservationError). */
const FULL_ROOM = /already full|locked|not found/i;

export const HTTP_TOO_MANY_REQUESTS = 429;

export function isRateLimited(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { status, statusCode, code, error: detail } = error as Record<string, unknown>;
  return (
    status === HTTP_TOO_MANY_REQUESTS ||
    statusCode === HTTP_TOO_MANY_REQUESTS ||
    code === HTTP_TOO_MANY_REQUESTS ||
    code === 'rateLimited' ||
    (typeof detail === 'object' &&
      detail !== null &&
      'code' in detail &&
      detail.code === 'rateLimited')
  );
}

export class RateLimitError extends Error {
  readonly code = 'rateLimited';

  constructor() {
    super(NET_ERROR_TEXT.rateLimited);
  }
}

/** Oda açma/katılma hatasını sınıflandırır; tanınmayanlar "ulaşılamadı" sayılır. */
export function classifyJoinError(error: unknown): NetErrorKind {
  if (isRateLimited(error)) return 'rateLimited';
  const code = (error as { code?: unknown } | null)?.code;
  const message = error instanceof Error ? error.message : String(error);
  if (typeof code === 'number' && ROOM_UNAVAILABLE_CODES.has(code)) return 'roomUnavailable';
  if (message.startsWith(INVALID_SQUAD_PREFIX)) return 'invalidSquad';
  if (FULL_ROOM.test(message)) return 'roomUnavailable';
  if (code === APPLICATION_ERROR) return 'roomUnavailable';
  return 'unreachable';
}
