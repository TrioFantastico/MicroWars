import { describe, expect, it } from 'vitest';
import { advanceFixedStep } from './fixedStep';

describe('advanceFixedStep', () => {
  it('artanı biriktirir', () => {
    expect(advanceFixedStep(0, 30, 50, 5)).toEqual({ steps: 0, accumulator: 30 });
    expect(advanceFixedStep(30, 30, 50, 5)).toEqual({ steps: 1, accumulator: 10 });
    expect(advanceFixedStep(10, 100, 50, 5)).toEqual({ steps: 2, accumulator: 10 });
  });

  it('uzun aradan sonra en fazla maxSteps işler, birikmişi atar', () => {
    const r = advanceFixedStep(0, 10_020, 50, 5);
    expect(r.steps).toBe(5);
    expect(r.accumulator).toBe(20);
  });

  it('negatif dt yok sayılır', () => {
    expect(advanceFixedStep(20, -100, 50, 5)).toEqual({ steps: 0, accumulator: 20 });
  });
});
