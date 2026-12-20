import { describe, expect, it } from 'vitest';
import {
  HTTP_TOO_MANY_REQUESTS,
  RateLimitError,
  isRateLimited,
  classifyJoinError,
  isAbilityRejection,
  serverErrorNotice,
} from './errors';

const err = (message: string, code?: number) => Object.assign(new Error(message), { code });

describe('serverErrorNotice', () => {
  it('geçersiz yerleşimde kısa uyarı, tekrar hazırda sessiz', () => {
    expect(serverErrorNotice('invalidPlacement')).toBeTruthy();
    expect(serverErrorNotice('alreadyReady')).toBeNull();
    expect(serverErrorNotice('wrongPhase')).toBeNull();
  });
});

describe('isRateLimited', () => {
  it.each([{ status: 401 }, { status: 500 }, { error: { code: 'locked' } }])(
    'diğer hataları hız sınırı saymaz: %j',
    (error) => expect(isRateLimited(error)).toBe(false),
  );
});

describe('classifyJoinError', () => {
  it.each([
    { code: HTTP_TOO_MANY_REQUESTS },
    new RateLimitError(),
    { error: { code: 'rateLimited' } },
  ])('oda açma ve katılmada hız sınırını önceliklendirir: %j', (error) =>
    expect(classifyJoinError(error)).toBe('rateLimited'),
  );

  it('oda yok veya kilitli', () => {
    expect(classifyJoinError(err('room "123456" not found', 522))).toBe('roomUnavailable');
    expect(classifyJoinError(err('room "123456" is locked', 522))).toBe('roomUnavailable');
    expect(classifyJoinError(err('123456 is already full.'))).toBe('roomUnavailable');
  });

  it('kadro reddi', () => {
    expect(classifyJoinError(err('Geçersiz kadro: slot sayısı', 526))).toBe('invalidSquad');
  });

  it('ağ hatası ulaşılamadı sayılır', () => {
    expect(classifyJoinError(new TypeError('Failed to fetch'))).toBe('unreachable');
    expect(classifyJoinError('bilinmeyen')).toBe('unreachable');
  });
});

describe('isAbilityRejection', () => {
  it('yetenek reddi kodlarını tanır', () => {
    expect(isAbilityRejection('invalidAbility')).toBe(true);
    expect(isAbilityRejection('wrongPhase')).toBe(true);
    expect(isAbilityRejection('invalidPlacement')).toBe(false);
  });
});
