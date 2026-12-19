import { balance, type MatchPhase } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { nextPhase, phaseDurationMs } from './phases.js';

describe('aşamalar', () => {
  it('sıra ve süreler balance ile uyumludur', () => {
    const order: [MatchPhase, number | null][] = [];
    for (let phase: MatchPhase | null = 'waiting'; phase; phase = nextPhase(phase)) {
      order.push([phase, phaseDurationMs(phase, balance)]);
    }
    const { timings } = balance;
    expect(order).toEqual([
      ['waiting', null],
      ['intro', timings.introSeconds * 1000],
      ['placement', timings.placementSeconds * 1000],
      ['battle', timings.battleMaxSeconds * 1000],
      ['transition', timings.transitionSeconds * 1000],
      ['raid', timings.raidMaxSeconds * 1000],
      ['result', null],
    ]);
  });
});
