import { describe, expect, it } from 'vitest';
import type { FrameUnit } from '@microwars/shared';
import { cueFrame, soundProfile, CHAMPION_SOUNDS, BEHAVIOR_SOUNDS } from './championSounds';
import { CHARGE, ChargeTracker } from './charge';
import { MAX_VOICES, panForX, SoundLimiter } from './limiter';
import { Priority, RECIPES, recipeDurationMs, type SoundId } from './recipes';

describe('öncelikli sınırlayıcı', () => {
  const pri: Record<string, 0 | 1 | 2 | 3> = { step: 0, shot: 1, charge: 2, meteor: 3 };
  const limiter = () =>
    new SoundLimiter<string>((id) => ({ windowMs: 1, max: 100, priority: pri[id]! }), 10);

  it('kalabalıkta önce adımlar kısılır, meteor her zaman çalar', () => {
    const l = limiter();
    let t = 0;
    const fill = (id: string, n: number) => {
      let ok = 0;
      for (let i = 0; i < n; i++) if (l.allow(id, (t += 2), 10_000)) ok++;
      return ok;
    };
    expect(fill('step', 10)).toBe(4);
    expect(fill('shot', 10)).toBe(4);
    expect(fill('step', 1)).toBe(0);
    expect(fill('charge', 10)).toBe(2);
    expect(fill('shot', 1)).toBe(0);
    expect(fill('meteor', 3)).toBe(3);
  });
});

describe('sol-sağ dağılım', () => {
  it('ortada 0, kenarlarda ±max, dışarıda kırpılır', () => {
    expect(panForX(640, 1280, 0.6)).toBe(0);
    expect(panForX(0, 1280, 0.6)).toBeCloseTo(-0.6);
    expect(panForX(1280, 1280, 0.6)).toBeCloseTo(0.6);
    expect(panForX(5000, 1280, 0.6)).toBeCloseTo(0.6);
    expect(panForX(10, 0, 0.6)).toBe(0);
  });
});

describe('ses profili', () => {
  it('tablodaki şampiyon kendi profili, bilinmeyen davranış varsayılanı, hiçbiri yoksa boş', () => {
    const [id, profile] = Object.entries(CHAMPION_SOUNDS)[0]!;
    expect(soundProfile(id)).toBe(profile);
    expect(soundProfile('yeni', { yeni: { behavior: 'ranged' } })).toBe(BEHAVIOR_SOUNDS.ranged);
    expect(soundProfile('yok', {})).toEqual({});
  });

  it('profillerdeki her ses tanımlı', () => {
    for (const p of [...Object.values(CHAMPION_SOUNDS), ...Object.values(BEHAVIOR_SOUNDS)]) {
      for (const id of [p.shot, p.swing, p.impact, p.step, p.charge]) {
        if (id) expect(RECIPES[id]).toBeDefined();
      }
    }
  });

  it('tetik karesi orandan, sınır içinde', () => {
    expect(cueFrame(6, 0)).toBe(0);
    expect(cueFrame(6, 0.5)).toBe(3);
    expect(cueFrame(6, 1)).toBe(5);
  });
});

describe('ChargeTracker', () => {
  const unit = (id: number, slot: number, state: FrameUnit['state'], x = 0, y = 0): FrameUnit => ({
    id,
    team: 0,
    slot,
    championId: 'c',
    x,
    y,
    hp: 10,
    maxHp: 10,
    state,
  });
  const run = (t: ChargeTracker, units: FrameUnit[], now: number, enemyY = 100) =>
    t.update(
      units,
      now,
      () => [{ x: 0, y: enemyY }],
      () => 1,
      () => true,
    );

  it('grup başına: yürümeye başlayınca bir, yaklaşınca en fazla bir daha', () => {
    const t = new ChargeTracker();
    expect(run(t, [unit(1, 0, 'idle'), unit(2, 0, 'idle')], 0)).toEqual([]);
    const first = run(t, [unit(1, 0, 'moving'), unit(2, 0, 'moving'), unit(3, 1, 'moving')], 10);
    expect(first.map((s) => s.slot)).toEqual([0, 1]);
    expect(run(t, [unit(1, 0, 'moving'), unit(3, 1, 'moving')], 20)).toEqual([]);
    // Yakın ama ilk nidadan çok kısa süre sonra: bekler.
    expect(run(t, [unit(1, 0, 'moving', 0, 98)], 30)).toEqual([]);
    const near = run(t, [unit(1, 0, 'moving', 0, 98)], 10 + CHARGE.minGapMs);
    expect(near).toHaveLength(1);
    for (let i = 0; i < 5; i++) {
      expect(run(t, [unit(1, 0, 'attacking', 0, 99)], 5000 + i * 2000)).toEqual([]);
    }
  });

  it('nidası olmayan şampiyon ve ölüler sayılmaz', () => {
    const t = new ChargeTracker();
    const shouts = t.update(
      [unit(1, 0, 'moving'), unit(2, 1, 'dead')],
      0,
      () => [],
      () => 1,
      () => false,
    );
    expect(shouts).toEqual([]);
  });
});

describe('karakter tarifleri', () => {
  it('nidalar çok sesli, ayak sesleri kalabalıkta kısılmaz, büyü isabeti yankılı', () => {
    const voice = RECIPES.barbarianCharge.layers[0]!;
    expect(voice.kind).toBe('voice');
    if (voice.kind === 'voice') expect(voice.voices).toBeGreaterThanOrEqual(3);
    expect(RECIPES.goblinCharge.layers.length).toBeGreaterThanOrEqual(3);
    // Hata: adım önceliği (eşzamanlı sesin %40'ı = 4.8) savaşta hep doluydu, adımlar hiç çalmıyordu.
    expect(RECIPES.giantStep.priority).toBe(Priority.charge);
    expect(RECIPES.goblinStep.priority).toBe(Priority.combat);
    // Dev adımında küçük hoparlörün duyabildiği (>100 Hz) bir katman olmalı.
    expect(RECIPES.giantStep.layers.some((l) => l.kind !== 'voice' && l.from > 100)).toBe(true);
    expect(RECIPES.spellImpact.echo).toBeDefined();
    expect(recipeDurationMs(RECIPES.spellImpact)).toBeGreaterThan(300);
  });

  it('meteor ve bina en yüksek öncelik; meteor çarpması vuruştan belirgin yüksek', () => {
    expect(RECIPES.meteorImpact.priority).toBe(Priority.major);
    expect(RECIPES.buildingCollapse.priority).toBe(Priority.major);
    const peak = (id: keyof typeof RECIPES) => Math.max(...RECIPES[id].layers.map((l) => l.gain));
    expect(peak('meteorImpact')).toBeGreaterThan(peak('hit') * 3);
    expect(RECIPES.meteorImpact.layers).toHaveLength(3);
  });
});

describe('ayak sesi hatası', () => {
  it('savaşta 4 vuruş/atış çalarken dev ve goblin adımı yine çalar', () => {
    const limiter = new SoundLimiter<keyof typeof RECIPES>((id) => ({
      ...RECIPES[id].limit,
      priority: RECIPES[id].priority,
    }));
    for (const id of ['hit', 'arrowShot', 'spellCast', 'death'] as const)
      expect(limiter.allow(id, 0, 500)).toBe(true);
    expect(limiter.allow('giantStep', 10, 150)).toBe(true);
    expect(limiter.allow('goblinStep', 10, 40)).toBe(true);
  });
});

describe('ses kalabalığı', () => {
  const limiter = () =>
    new SoundLimiter<SoundId>((id) => ({ ...RECIPES[id].limit, priority: RECIPES[id].priority }));

  it('aynı vuruş, ok, büyü ve ölüm sesi en erken 120 ms sonra yinelenir', () => {
    for (const id of [
      'hit',
      'giantHit',
      'arrow',
      'arrowShot',
      'arrowImpact',
      'spellCast',
      'spellImpact',
      'death',
    ] as const) {
      const l = limiter();
      expect([0, 0, 119, 120].map((t) => l.allow(id, t, 10))).toEqual([true, false, false, true]);
    }
  });

  it('döngülerle birlikte en fazla 7 ses; meteor, yıkılma, boru ve zafer yine çalar', () => {
    const l = limiter();
    const loops = 2;
    const normal = (Object.keys(RECIPES) as SoundId[]).filter(
      (id) => RECIPES[id].priority !== Priority.major,
    );
    const played = normal.filter((id) => l.allow(id, 0, 5000, loops)).length;
    expect(played + loops).toBe(MAX_VOICES);
    expect(MAX_VOICES).toBe(7);
    for (const id of [
      'meteorFall',
      'meteorImpact',
      'buildingCollapse',
      'battleStart',
      'victory',
    ] as const)
      expect(l.allow(id, 0, 5000, loops)).toBe(true);
    expect(l.allow('barbarianCharge', 300, 500, loops)).toBe(false);
  });
});
