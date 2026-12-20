import { describe, expect, it } from 'vitest';
import { createRng } from '@microwars/sim';
import { arenaTerrainPlan, jaggedEdge, seedFrom, TERRAIN, villageTerrainPlan } from './plan';

const arena = { width: 24, height: 40, neutralDepth: 4 };

describe('arenaTerrainPlan', () => {
  it('aynı arenaId aynı plan; farklı arenaId farklı süsler', () => {
    expect(arenaTerrainPlan(arena, 0, 'a')).toEqual(arenaTerrainPlan(arena, 0, 'a'));
    expect(arenaTerrainPlan(arena, 0, 'a').decor).not.toEqual(
      arenaTerrainPlan(arena, 0, 'b').decor,
    );
  });

  it('süsler iki oyuncuda aynı dünya noktasında; dokular bakış açısına göre', () => {
    const p0 = arenaTerrainPlan(arena, 0, 'a');
    const p1 = arenaTerrainPlan(arena, 1, 'a');
    expect(p1.decor).toEqual(p0.decor);
    expect(p0.fills.map((f) => f.texture)).toEqual(['dry', 'dirt', 'grass']);
    expect(p1.fills.map((f) => f.texture)).toEqual(['grass', 'dirt', 'dry']);
  });

  it('seyrek: süs sayısı alanla orantılı ve sınırlı', () => {
    const { decor } = arenaTerrainPlan(arena, 0, 'a');
    expect(decor.length).toBeLessThan(80);
    for (const d of decor) expect(d.alpha).toBeLessThanOrEqual(0.7);
  });
});

describe('jaggedEdge', () => {
  it('uçlar sabit, ara noktalar en fazla genlik kadar sapar', () => {
    const edge = jaggedEdge({ x: 0, y: 18 }, { x: 24, y: 18 }, createRng(seedFrom('x')));
    expect(edge[0]).toEqual({ x: 0, y: 18 });
    expect(edge.at(-1)).toEqual({ x: 24, y: 18 });
    for (const p of edge) expect(Math.abs(p.y - 18)).toBeLessThanOrEqual(TERRAIN.edgeAmplitude);
    expect(edge.some((p) => p.y !== 18)).toBe(true);
  });
});

describe('villageTerrainPlan', () => {
  it('grass + dirt şerit; süsler yapı tabanlarının altına gelmez', () => {
    const footprints = [
      { x: 10, y: 10, w: 4, h: 4 },
      { x: 20, y: 25, w: 3, h: 3 },
    ];
    const plan = villageTerrainPlan(
      { width: 30, height: 30, lane: { minX: 0, maxX: 3 }, footprints },
      'village',
    );
    expect(plan.fills.map((f) => f.texture)).toEqual(['grass', 'dirt']);
    expect(plan.decor.length).toBeGreaterThan(0);
    for (const d of plan.decor) {
      for (const f of footprints) {
        const inside =
          Math.abs(d.at.x - f.x) <= f.w / 2 + TERRAIN.structureMargin &&
          Math.abs(d.at.y - f.y) <= f.h / 2 + TERRAIN.structureMargin;
        expect(inside).toBe(false);
      }
    }
  });
});
