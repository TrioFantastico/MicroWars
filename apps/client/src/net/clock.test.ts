import { balance } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { estimateOffset, phaseDurationMs, ServerClock, toLocalTime } from './clock';

const intro = balance.timings.introSeconds * 1000;

describe('clock', () => {
  it('aşama süreleri balance.timings ile aynı; bekleme ve sonuç süresiz', () => {
    expect(phaseDurationMs('intro')).toBe(intro);
    expect(phaseDurationMs('placement')).toBe(balance.timings.placementSeconds * 1000);
    expect(phaseDurationMs('waiting')).toBeNull();
    expect(phaseDurationMs('result')).toBeNull();
  });

  it('canlı aşama değişiminden saat farkı', () => {
    // Sunucu saati cihazdan 5 sn ileride.
    const local = 1_000_000;
    const serverEnds = local + 5000 + intro;
    const offset = estimateOffset(serverEnds, intro, local);
    expect(offset).toBe(5000);
    expect(toLocalTime(serverEnds, offset)).toBe(local + intro);
  });

  it('canlı görülmeyen değişim farkı değiştirmez, sonraki aşamalara uygulanır', () => {
    const clock = new ServerClock();
    clock.observe('intro', 10_000 + intro, 7_000, true); // fark 3000
    expect(clock.offset).toBe(3000);
    clock.observe('placement', 99_999, 50_000, false);
    expect(clock.offset).toBe(3000);
    expect(clock.localEndsAt(43_000)).toBe(40_000);
  });

  it('süresiz aşama ve phaseEndsAt 0 ölçüm vermez', () => {
    const clock = new ServerClock();
    clock.observe('waiting', 0, 5, true);
    clock.observe('intro', 0, 5, true);
    expect(clock.offset).toBe(0);
    expect(clock.localEndsAt(0)).toBeUndefined();
  });
});
