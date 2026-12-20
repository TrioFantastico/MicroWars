import { describe, expect, it } from 'vitest';
import { ambienceGain, AMBIENCE, runLoopGain, RUN_LOOP } from './atmosphere';
import { SHOUTS, ShoutScheduler } from './charge';
import {
  alignEnd,
  fileForSound,
  isAudioResponse,
  leadingSilenceS,
  LEVEL,
  levelGain,
  pickVariant,
  variantUrls,
} from './fileSounds';

describe('dosya sesleri (saf)', () => {
  it('çeşit adresleri ve SoundId eşlemesi', () => {
    expect(variantUrls('war_horn', '/')).toEqual([
      '/assets/sounds/war_horn.mp3',
      '/assets/sounds/war_horn_2.mp3',
      '/assets/sounds/war_horn_3.mp3',
    ]);
    expect(fileForSound('battleStart')).toBe('war_horn');
    expect(fileForSound('giantStep')).toBe('dev_step');
    // Yakın vuruş sesleri dosyasız kalır.
    expect(fileForSound('hit')).toBeUndefined();
    expect(fileForSound('giantHit')).toBeUndefined();
  });

  it('Vite yedeği (HTML) ve 404 ses sayılmaz', () => {
    expect(isAudioResponse(true, 'audio/mpeg')).toBe(true);
    expect(isAudioResponse(true, 'text/html')).toBe(false);
    expect(isAudioResponse(false, 'audio/mpeg')).toBe(false);
  });

  it('baştaki sessizlik atlanır, düzey eşitlenir', () => {
    const rate = 1000;
    const data = new Float32Array(1000);
    for (let i = 300; i < 1000; i++) data[i] = i % 2 ? 0.5 : -0.5;
    expect(leadingSilenceS([data], rate)).toBeCloseTo(0.3 - LEVEL.preRollS, 5);
    expect(leadingSilenceS([new Float32Array(10)], rate)).toBe(0);
    expect(levelGain([data], rate, 0.3)).toBeCloseTo(LEVEL.targetRms / 0.5, 5);
    // Çok kısık dosya üst sınıra takılır.
    const quiet = new Float32Array(100).fill(0.0001);
    expect(levelGain([quiet], rate, 0)).toBe(LEVEL.maxGain);
  });

  it('çeşit seçimi ve bitişe hizalama', () => {
    expect(pickVariant([], 0.5)).toBeUndefined();
    expect(pickVariant(['a', 'b', 'c'], 0.99)).toBe('c');
    expect(alignEnd(0.1, 3, 1.5)).toEqual({ delayS: 0, offsetS: 1.5 });
    const short = alignEnd(0.1, 1.1, 1.5);
    expect(short.delayS).toBeCloseTo(0.5);
    expect(short.offsetS).toBe(0.1);
  });
});

describe('atmosfer ve nidalar', () => {
  it('battle_loop yaşayan azaldıkça kısılır, kimse yoksa susar', () => {
    expect(ambienceGain(40, 40)).toBeCloseTo(AMBIENCE.gain);
    expect(ambienceGain(10, 40)).toBeLessThan(ambienceGain(30, 40));
    expect(ambienceGain(1, 40)).toBeGreaterThan(0);
    expect(ambienceGain(0, 40)).toBe(0);
    expect(runLoopGain(0)).toBe(0);
    expect(runLoopGain(100)).toBe(RUN_LOOP.gain);
  });

  it('ilk nida hemen, sonrakiler 9-14 sn arayla ve tek tek', () => {
    const s = new ShoutScheduler(() => 0.5);
    const gap = (SHOUTS.minGapMs + SHOUTS.maxGapMs) / 2;
    expect([SHOUTS.minGapMs, SHOUTS.maxGapMs]).toEqual([9000, 14000]);
    // Rastgele nida ilk hücumdan önce çalmaz.
    expect(s.pick(['a', 'b'], 60_000)).toBeNull();
    expect(s.tryShout(60_000, 1000)).toBe(true);
    expect(s.tryShout(60_000, 1000)).toBe(false);
    expect(s.tryShout(60_000 + gap - 1, 1000)).toBe(false);
    expect(s.pick(['a', 'b'], 60_000 + gap - 1)).toBeNull();
    expect(s.pick([], 60_000 + gap)).toBeNull();
    expect(s.pick(['a', 'b'], 60_000 + gap)).toBe('b');
    expect(s.tryShout(60_000 + gap, 1000)).toBe(true);
    expect(s.pick(['a', 'b'], 60_000 + gap + 100)).toBeNull();
  });

  it('aralıktan uzun nida bitmeden yenisi başlamaz', () => {
    const s = new ShoutScheduler(() => 0);
    expect(s.tryShout(0, 20_000)).toBe(true);
    expect(s.tryShout(SHOUTS.minGapMs, 1000)).toBe(false);
    expect(s.tryShout(20_000, 1000)).toBe(true);
  });
});
