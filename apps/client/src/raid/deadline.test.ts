import { afterEach, describe, expect, it, vi } from 'vitest';
import { balance, type TransitionResult } from '@microwars/shared';
import type { FrameClock } from '../battle/LocalSimSource';
import { scheduleDeadline } from './deadline';
import { buildLocalRaidInput } from './raid';
import { RaidSource } from './RaidSource';

afterEach(() => vi.useRealTimers());

const hp = Object.values(balance.champions)[0]!.hp;
const attacker: TransitionResult = {
  team: 0,
  slots: [
    {
      slot: 0,
      championId: Object.keys(balance.champions)[0]!,
      level: 1,
      units: [{ hp, maxHp: hp }],
      revived: 0,
    },
  ],
};

/** Hiç kare vermeyen saat: sekme arkada, rAF hiç çalışmıyor. */
const frozen: FrameClock = { now: () => 0, request: () => 1, cancel: () => undefined };

describe('scheduleDeadline', () => {
  it("phaseEndsAt'ten lead kadar önce çağırır, geçtiyse hemen", () => {
    vi.useFakeTimers();
    const due = vi.fn();
    scheduleDeadline(10_000, 0, 2000, due);
    vi.advanceTimersByTime(7999);
    expect(due).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(due).toHaveBeenCalledOnce();
    const late = vi.fn();
    scheduleDeadline(1000, 5000, 2000, late);
    vi.advanceTimersByTime(0);
    expect(late).toHaveBeenCalledOnce();
  });

  it('iptal edilince çağırmaz', () => {
    vi.useFakeTimers();
    const due = vi.fn();
    scheduleDeadline(5000, 0, 2000, due)();
    vi.advanceTimersByTime(10_000);
    expect(due).not.toHaveBeenCalled();
  });

  it('kare gelmese de son anda baskın çizilmeden biter ve sonuç bir kez verilir', () => {
    vi.useFakeTimers();
    const source = new RaidSource(balance, buildLocalRaidInput(1, attacker, balance), frozen);
    const ends = vi.fn();
    source.onEnd(ends);
    source.start();
    scheduleDeadline(60_000, 0, 2000, () => source.finishNow());
    vi.advanceTimersByTime(58_000);
    expect(ends).toHaveBeenCalledOnce();
    expect(source.isFinished).toBe(true);
  });
});
