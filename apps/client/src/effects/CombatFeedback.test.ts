import { describe, expect, it, vi } from 'vitest';
import type { FrameUnit, SimEvent } from '@microwars/shared';
import { CombatFeedback } from './CombatFeedback';
import type { HitEffects } from './HitEffects';
import type { Shaker } from './Shaker';

const unit = (id: number, team: 0 | 1, championId: string, x: number): FrameUnit => ({
  id,
  team,
  slot: 0,
  championId,
  x,
  y: 0,
  hp: 100,
  maxHp: 100,
  state: 'attacking',
});
const hit = (sourceId: number, targetId: number): SimEvent => ({
  type: 'damage',
  tick: 1,
  sourceId,
  targetId,
  amount: 70,
});

function setup(hasAtlas: boolean) {
  const projectile = vi.fn<HitEffects['projectile']>(() => hasAtlas);
  const ring = vi.fn();
  const arrow = vi.fn();
  const flashUnit = vi.fn();
  const holdFlash = vi.fn();
  const castUnit = vi.fn();
  const spark = vi.fn();
  const feedback = new CombatFeedback({
    effects: { projectile, ring, arrow, spark } as unknown as HitEffects,
    shaker: {} as Shaker,
    radii: (r) => ({ rx: r, ry: r }),
    panOf: () => 0,
    flashUnit,
    holdFlash,
    castUnit,
  });
  const units = [
    unit(1, 0, 'buyucu', 0),
    unit(2, 0, 'okcu', 0),
    unit(10, 1, 'barbar', 5),
    unit(11, 1, 'barbar', 6),
  ];
  feedback.units(units, (u) => ({ x: u.x, y: u.y }), 0);
  return { feedback, projectile, ring, arrow, flashUnit, holdFlash, castUnit, spark, units };
}

describe('CombatFeedback büyücü vuruşu', () => {
  it('hedefe tek büyü topu uçar, varınca hasar alan herkes parlar', () => {
    const { feedback, projectile, ring, flashUnit } = setup(true);
    feedback.events([hit(1, 10), hit(1, 11)]);

    expect(projectile).toHaveBeenCalledTimes(1);
    const [kind, from, to, onArrive] = projectile.mock.calls[0]!;
    expect([kind, from, to]).toEqual(['orb', { x: 0, y: 0 }, { x: 5, y: 0 }]);
    expect(flashUnit).not.toHaveBeenCalled();

    onArrive!();
    expect(ring).toHaveBeenCalledTimes(1);
    expect(flashUnit.mock.calls).toEqual([[10], [11]]);
  });

  it('efekt atlası yoksa halka ve parlama hemen', () => {
    const { feedback, ring, flashUnit } = setup(false);
    feedback.events([hit(1, 10), hit(1, 11)]);
    expect(ring).toHaveBeenCalledTimes(1);
    expect(flashUnit.mock.calls).toEqual([[10], [11]]);
  });

  it('top, olay sırasından bağımsız, büyücüye en yakın kurbana gider', () => {
    const { feedback, projectile } = setup(true);
    feedback.events([hit(1, 11), hit(1, 10)]);
    expect(projectile).toHaveBeenCalledTimes(1);
    expect(projectile.mock.calls[0]![2]).toEqual({ x: 5, y: 0 });
  });

  it('atış animasyonu bir kez; can düşüşü kıvılcımı top yoldayken bekler', () => {
    const { feedback, castUnit, holdFlash, spark, units } = setup(true);
    feedback.prepare([hit(1, 10), hit(1, 11)], 1000);
    expect(castUnit.mock.calls).toEqual([[1]]);
    expect(holdFlash.mock.calls.map((c) => c[0] as number)).toEqual([10, 11]);
    const at = (u: FrameUnit) => ({ x: u.x, y: u.y });
    const hurt = (hp: number) => units.map((u) => ({ ...u, hp }));
    feedback.units(hurt(90), at, 1000);
    // 10 ve 11 bekler; 1 ve 2'nin kıvılcımı anında.
    expect(spark).toHaveBeenCalledTimes(2);
    feedback.units(hurt(80), at, 1300);
    expect(spark).toHaveBeenCalledTimes(6);
  });

  it('okçu atışı ek parlama tetiklemez', () => {
    const { feedback, projectile, flashUnit } = setup(true);
    feedback.events([hit(2, 10)]);
    expect(projectile.mock.calls[0]![0]).toBe('arrow');
    projectile.mock.calls[0]![3]?.();
    expect(flashUnit).not.toHaveBeenCalled();
  });
});
