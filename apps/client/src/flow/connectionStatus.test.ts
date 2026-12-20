import { describe, expect, it } from 'vitest';
import { STATUS_TEXT, statusText } from './connectionStatus';

describe('statusText', () => {
  it('sorun yoksa bant yok', () => {
    expect(statusText({ reconnecting: false, opponentAway: false })).toBeNull();
  });

  it('rakip koptuysa bekleme, kendimiz koptuysa yeniden bağlanma (öncelikli)', () => {
    expect(statusText({ reconnecting: false, opponentAway: true })).toBe(STATUS_TEXT.opponentAway);
    expect(statusText({ reconnecting: true, opponentAway: true })).toBe(STATUS_TEXT.reconnecting);
  });
});
