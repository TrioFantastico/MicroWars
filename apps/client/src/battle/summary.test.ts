import { describe, expect, it } from 'vitest';
import type { FrameUnit } from '@microwars/shared';
import { slotStartHp, teamSummary } from './summary';

const u = (
  id: number,
  team: 0 | 1,
  slot: number,
  hp: number,
  maxHp = 100,
  dead = false,
): FrameUnit => ({
  id,
  team,
  slot,
  championId: 'x',
  x: 0,
  y: 0,
  hp,
  maxHp,
  state: dead ? 'dead' : 'idle',
});

describe('slotStartHp', () => {
  it('slot başına ilk karedeki toplam can', () => {
    const units = [u(1, 0, 0, 100), u(2, 0, 0, 100), u(3, 0, 1, 50), u(4, 1, 0, 70)];
    expect(slotStartHp(units, 0, 3)).toEqual([200, 50, 0]);
    expect(slotStartHp(units, 1, 3)).toEqual([70, 0, 0]);
  });
});

describe('teamSummary', () => {
  it('oran slot oranlarının ortalamasıdır; yaşayanlar slot başına sayılır', () => {
    const units = [u(1, 0, 0, 100), u(2, 0, 0, 0, 100, true), u(3, 0, 1, 25), u(4, 1, 0, 100)];
    // Slot 0: 100/200, slot 1: 25/50 → ortalama 0.5.
    expect(teamSummary(units, 0, [200, 50])).toEqual({ alive: [1, 1], hpRatio: 0.5 });
  });

  it('ölen birim kareden çıksa da oran saklanan başlangıca göre kalır', () => {
    const start = [200, 50];
    const withDead = [u(1, 0, 0, 100), u(2, 0, 0, 0, 100, true), u(3, 0, 1, 50)];
    const removed = [u(1, 0, 0, 100), u(3, 0, 1, 50)];
    expect(teamSummary(removed, 0, start)).toEqual(teamSummary(withDead, 0, start));
    expect(teamSummary(removed, 0, start).hpRatio).toBe(0.75);
  });

  it('dev slotu tek başına çubuğu belirlemez', () => {
    // Slot 0: 2 dev (toplam 3000 can) tam canlı; diğer 4 slot (100 canlı 10 asker) tamamen öldü.
    const devs = [u(1, 0, 0, 1500, 1500), u(2, 0, 0, 1500, 1500)];
    const start = [3000, 1000, 1000, 1000, 1000];
    const summary = teamSummary(devs, 0, start);
    expect(summary.hpRatio).toBeCloseTo(1 / 5);
    // Toplam can oranı (3000/7000) olsaydı çubuk daha yüksek görünürdü.
    expect(summary.hpRatio).toBeLessThan(3000 / 7000);
  });

  it('slot yoksa oran 0', () => {
    expect(teamSummary([], 0, [])).toEqual({ alive: [], hpRatio: 0 });
  });
});
