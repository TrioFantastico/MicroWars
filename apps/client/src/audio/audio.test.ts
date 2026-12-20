import { describe, expect, it } from 'vitest';
import type { SimEvent } from '@microwars/shared';
import { attackCues, eventSound, HpDropWatcher } from './cues';
import { pitchRatio, SoundLimiter } from './limiter';
import { loadMuted, saveMuted, SOUND_PREF_KEY } from './preference';
import { RECIPES, recipeDurationMs } from './recipes';

describe('SoundLimiter', () => {
  const limiter = () =>
    new SoundLimiter<'a' | 'b'>(() => ({ windowMs: 100, max: 3, priority: 2 }), /* maxVoices */ 5);

  it('aynı ses pencerede en fazla max kez çalar, pencere geçince yine çalar', () => {
    const l = limiter();
    const results = [0, 10, 20, 30, 40].map((t) => l.allow('a', t, 10));
    expect(results).toEqual([true, true, true, false, false]);
    expect(l.allow('a', 105, 10)).toBe(true);
  });

  it('84 birim aynı anda vursa da en fazla max ses', () => {
    const l = limiter();
    let played = 0;
    for (let i = 0; i < 84; i++) if (l.allow('a', 0, 50)) played++;
    expect(played).toBe(3);
  });

  it('eşzamanlı ses sınırı farklı sesleri de keser, biten ses yer açar', () => {
    const l = new SoundLimiter<string>(() => ({ windowMs: 1, max: 10, priority: 2 }), 2);
    expect(l.allow('a', 0, 100)).toBe(true);
    expect(l.allow('b', 0, 100)).toBe(true);
    expect(l.allow('c', 0, 100)).toBe(false);
    expect(l.allow('c', 101, 100)).toBe(true);
  });
});

describe('pitchRatio', () => {
  it('ortada 1, uçlarda ±cent', () => {
    expect(pitchRatio(0.5, 100)).toBe(1);
    expect(pitchRatio(0, 1200)).toBeCloseTo(0.5);
    expect(pitchRatio(1, 1200)).toBeCloseTo(2);
    expect(pitchRatio(0.9, 0)).toBe(1);
  });
});

describe('ses tercihi', () => {
  it('kaydeder ve okur', () => {
    const map = new Map<string, string>();
    const store = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    };
    expect(loadMuted(store)).toBe(false);
    saveMuted(store, true);
    expect(map.get(SOUND_PREF_KEY)).toBe('1');
    expect(loadMuted(store)).toBe(true);
  });

  it('depolama yoksa veya hata atarsa varsayılan, hata yok', () => {
    const broken = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceeded');
      },
    };
    expect(loadMuted(null)).toBe(false);
    expect(loadMuted(broken)).toBe(false);
    expect(() => saveMuted(broken, true)).not.toThrow();
    expect(() => saveMuted(null, true)).not.toThrow();
  });
});

describe('HpDropWatcher', () => {
  it('yalnız düşen canı bildirir, ilk görüleni saymaz', () => {
    const w = new HpDropWatcher<number | string>();
    expect(
      w.update([
        { id: 1, hp: 100 },
        { id: 'kule', hp: 500 },
      ]),
    ).toEqual([]);
    expect(
      w.update([
        { id: 1, hp: 90 },
        { id: 'kule', hp: 500 },
        { id: 2, hp: 50 },
      ]),
    ).toEqual([1]);
    expect(
      w.update([
        { id: 1, hp: 95 },
        { id: 2, hp: 40 },
      ]),
    ).toEqual([2]);
  });
});

describe('attackCues', () => {
  const dmg = (tick: number, sourceId: number | string, targetId: number | string): SimEvent => ({
    type: 'damage',
    tick,
    sourceId,
    targetId,
    amount: 5,
  });
  const behaviors: Record<number, 'ranged' | 'aoe' | 'melee'> = {
    1: 'ranged',
    2: 'aoe',
    3: 'melee',
  };

  it('okçu ok, büyücü büyü (tick başına bir), yakın dövüş ve yapı yok', () => {
    const cues = attackCues(
      [
        dmg(5, 1, 10),
        dmg(5, 2, 11),
        dmg(5, 2, 12),
        dmg(5, 3, 13),
        dmg(5, 'kule', 1),
        dmg(6, 2, 11),
      ],
      (id) => behaviors[id],
    );
    expect(cues).toEqual([
      { kind: 'arrow', sourceId: 1, targetId: 10, targetIds: [10] },
      { kind: 'spell', sourceId: 2, targetId: 11, targetIds: [11, 12] },
      { kind: 'spell', sourceId: 2, targetId: 11, targetIds: [11] },
    ]);
  });

  it('kaynağı bilinmeyen (sunucu olayı yok) için atış uydurmaz', () => {
    expect(attackCues([dmg(1, 99, 1)], () => undefined)).toEqual([]);
  });
});

describe('eventSound ve tarifler', () => {
  it('olay sesleri', () => {
    expect(eventSound({ type: 'death', tick: 1, unitId: 1 })).toBe('death');
    expect(eventSound({ type: 'meteor', tick: 1, phase: 'cast', team: 0, x: 0, y: 0 })).toBe(
      'meteorFall',
    );
    expect(eventSound({ type: 'meteor', tick: 1, phase: 'impact', team: 0, x: 0, y: 0 })).toBe(
      'meteorImpact',
    );
    expect(
      eventSound({ type: 'buildingDestroyed', tick: 1, structureId: 'a', structureType: 'x' }),
    ).toBe('buildingCollapse');
  });

  it('her tarif en fazla 2 sn ve sınırlı', () => {
    for (const r of Object.values(RECIPES)) {
      expect(recipeDurationMs(r)).toBeGreaterThan(0);
      expect(recipeDurationMs(r)).toBeLessThanOrEqual(2000);
      expect(r.limit.max).toBeGreaterThan(0);
    }
  });
});
