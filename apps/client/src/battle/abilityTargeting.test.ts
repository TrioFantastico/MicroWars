import { describe, expect, it } from 'vitest';
import {
  buttonState,
  cancelAim,
  createTargeting,
  drop,
  expirePending,
  isValidTarget,
  onOwnCast,
  onRejected,
  remainingCharges,
  restoreUsed,
  startAim,
  warningProgress,
} from './abilityTargeting';

const arena = { width: 24, height: 40 };
const inside = { x: 12, y: 30 };

describe('abilityTargeting', () => {
  it('starts ready with full charges', () => {
    const s = createTargeting(1);
    expect(buttonState(s)).toBe('ready');
    expect(remainingCharges(s)).toBe(1);
  });

  it('valid drop sends and waits; charge drops only on own cast', () => {
    const aimed = startAim(createTargeting(1));
    expect(buttonState(aimed)).toBe('aiming');
    const { state, result } = drop(aimed, inside, false, arena, 1000);
    expect(result).toEqual({ kind: 'cast', target: inside });
    expect(buttonState(state)).toBe('pending');
    expect(remainingCharges(state)).toBe(1);
    const cast = onOwnCast(state);
    expect(remainingCharges(cast)).toBe(0);
    expect(buttonState(cast)).toBe('empty');
  });

  it('drop over the strip or outside the arena cancels without sending', () => {
    const aimed = startAim(createTargeting(1));
    for (const [p, strip] of [
      [inside, true],
      [{ x: -0.1, y: 10 }, false],
      [{ x: 5, y: 40.1 }, false],
    ] as const) {
      const { state, result } = drop(aimed, p, strip, arena, 0);
      expect(result.kind).toBe('cancel');
      expect(buttonState(state)).toBe('ready');
    }
  });

  it('cancelAim closes aiming without sending', () => {
    expect(buttonState(cancelAim(startAim(createTargeting(1))))).toBe('ready');
  });

  it('arena edges are valid targets (sim accepts them)', () => {
    expect(isValidTarget({ x: 0, y: 0 }, false, arena)).toBe(true);
    expect(isValidTarget({ x: 24, y: 40 }, false, arena)).toBe(true);
  });

  it('cannot aim while pending or without charges', () => {
    const pending = drop(startAim(createTargeting(1)), inside, false, arena, 0).state;
    expect(startAim(pending)).toBe(pending);
    const empty = onOwnCast(pending);
    expect(startAim(empty)).toBe(empty);
  });

  it('rejection reopens the button without spending the charge', () => {
    const pending = drop(startAim(createTargeting(1)), inside, false, arena, 0).state;
    const s = onRejected(pending);
    expect(buttonState(s)).toBe('ready');
    expect(remainingCharges(s)).toBe(1);
  });

  it('silent ignore: pending expires after the timeout', () => {
    const pending = drop(startAim(createTargeting(1)), inside, false, arena, 100).state;
    expect(buttonState(expirePending(pending, 1099, 1000))).toBe('pending');
    expect(buttonState(expirePending(pending, 1100, 1000))).toBe('ready');
  });

  it('multiple charges count down per own cast', () => {
    let s = createTargeting(2);
    s = onOwnCast(s);
    expect(buttonState(s)).toBe('ready');
    expect(remainingCharges(onOwnCast(s))).toBe(0);
  });

  it('warning fills over delay ticks by render tick', () => {
    expect(warningProgress(10, 10, 40)).toBe(0);
    expect(warningProgress(30, 10, 40)).toBe(0.5);
    expect(warningProgress(80, 10, 40)).toBe(1);
    expect(warningProgress(5, 10, 40)).toBe(0);
    expect(warningProgress(5, 10, 0)).toBe(1);
  });
});

describe('restoreUsed', () => {
  it('saklanan kullanılmış hak geri yüklenir, 0..charges aralığında', () => {
    expect(remainingCharges(restoreUsed(createTargeting(2), 1))).toBe(1);
    expect(remainingCharges(restoreUsed(createTargeting(2), 5))).toBe(0);
    expect(remainingCharges(restoreUsed(createTargeting(2), -1))).toBe(2);
  });

  it('görülen kullanımı azaltmaz', () => {
    const s = onOwnCast(onOwnCast(createTargeting(3)));
    expect(restoreUsed(s, 1).used).toBe(2);
  });
});
