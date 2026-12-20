import { balance, type Team } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { depthFromScreenY, DepthLayer } from './depth';
import { isoForArena, screenToWorld, worldToScreen } from './projection';
import { isInOwnHalf, zoneOf } from './zones';

const arena = { width: 40, height: 24, neutralDepth: 4 };
const teams: Team[] = [0, 1];

const wide = { width: 40, height: 24, neutralDepth: 4 };
const tall = { width: 24, height: 40, neutralDepth: 4 };
const sizes = [wide, tall];

function corners(size: { width: number; height: number }) {
  return [
    { x: 0, y: 0 },
    { x: size.width, y: 0 },
    { x: 0, y: size.height },
    { x: size.width, y: size.height },
  ];
}

// balance'taki arena 24x40; izdüşüm ölçüden bağımsız olduğu için yatay 40x24 de denenir.
describe('izometrik izdüşüm', () => {
  it('origin arena ölçüsünden: 40x24 → 512, 24x40 → 768; karo 32x16', () => {
    expect(isoForArena(wide)).toEqual({
      originX: 512,
      originY: 64,
      halfTileWidth: 16,
      halfTileHeight: 8,
    });
    expect(isoForArena(tall)).toEqual({
      originX: 768,
      originY: 64,
      halfTileWidth: 16,
      halfTileHeight: 8,
    });
  });

  it('iki ölçüde ve iki takımda gidiş-dönüş aynı noktayı verir', () => {
    for (const size of sizes) {
      const points = [...corners(size), { x: 12.5, y: 3.25 }, { x: 7, y: 19 }];
      for (const team of teams) {
        for (const p of points) {
          const back = screenToWorld(worldToScreen(p, team, size), team, size);
          expect(back.x).toBeCloseTo(p.x);
          expect(back.y).toBeCloseTo(p.y);
        }
      }
    }
  });

  it('takım 0 köşeleri beklenen ekran konumlarına düşer (40x24)', () => {
    expect(worldToScreen({ x: 0, y: 0 }, 0, wide)).toEqual({ x: 512, y: 64 });
    expect(worldToScreen({ x: 40, y: 0 }, 0, wide)).toEqual({ x: 1152, y: 384 });
    expect(worldToScreen({ x: 0, y: 24 }, 0, wide)).toEqual({ x: 128, y: 256 });
    expect(worldToScreen({ x: 40, y: 24 }, 0, wide)).toEqual({ x: 768, y: 576 });
  });

  it('takım 0 köşeleri beklenen ekran konumlarına düşer (24x40)', () => {
    expect(worldToScreen({ x: 0, y: 0 }, 0, tall)).toEqual({ x: 768, y: 64 });
    expect(worldToScreen({ x: 24, y: 0 }, 0, tall)).toEqual({ x: 1152, y: 256 });
    expect(worldToScreen({ x: 0, y: 40 }, 0, tall)).toEqual({ x: 128, y: 384 });
    expect(worldToScreen({ x: 24, y: 40 }, 0, tall)).toEqual({ x: 512, y: 576 });
  });

  it('takım 1 için alan çevrilir: karşı köşeler yer değiştirir', () => {
    for (const size of sizes) {
      const { width: w, height: h } = size;
      expect(worldToScreen({ x: w, y: h }, 1, size)).toEqual(
        worldToScreen({ x: 0, y: 0 }, 0, size),
      );
      expect(worldToScreen({ x: 0, y: 0 }, 1, size)).toEqual(
        worldToScreen({ x: w, y: h }, 0, size),
      );
      expect(worldToScreen({ x: 0, y: h }, 1, size)).toEqual(
        worldToScreen({ x: w, y: 0 }, 0, size),
      );
    }
  });

  it('her iki takımın kendi yarısı ekranda aynı yere ve sol alta düşer', () => {
    for (const size of sizes) {
      const quarter = (size.height - size.neutralDepth) / 4;
      const own0 = { x: size.width / 2, y: size.height - quarter };
      const own1 = { x: size.width - own0.x, y: size.height - own0.y };
      const s0 = worldToScreen(own0, 0, size);
      expect(worldToScreen(own1, 1, size)).toEqual(s0);
      expect(isInOwnHalf(own0, 0, size)).toBe(true);
      expect(isInOwnHalf(own1, 1, size)).toBe(true);
      // Tanıtım ipucu: "Sol alttaki alan senin, sağ üstteki rakibin."
      const enemy = worldToScreen({ x: size.width / 2, y: quarter }, 0, size);
      expect(s0.x).toBeLessThan(enemy.x);
      expect(s0.y).toBeGreaterThan(enemy.y);
    }
  });

  it('arena her iki ölçüde ve takımda ekrandaki kutuya tam oturur', () => {
    for (const size of sizes) {
      for (const team of teams) {
        const pts = corners(size).map((p) => worldToScreen(p, team, size));
        expect(Math.min(...pts.map((c) => c.x))).toBe(128);
        expect(Math.max(...pts.map((c) => c.x))).toBe(1152);
        expect(Math.min(...pts.map((c) => c.y))).toBe(64);
        expect(Math.max(...pts.map((c) => c.y))).toBe(576);
      }
    }
  });
});

describe('bölgeler', () => {
  it('sınırlar height ve neutralDepth değerlerinden gelir', () => {
    expect(zoneOf(14, 0, arena)).toBe('own');
    expect(zoneOf(13.9, 0, arena)).toBe('neutral');
    expect(zoneOf(10, 0, arena)).toBe('enemy');
    expect(zoneOf(10, 1, arena)).toBe('own');
    expect(zoneOf(12, 1, arena)).toBe('neutral');
  });

  it('arena dışını kendi yarı saymaz', () => {
    expect(isInOwnHalf({ x: -1, y: 20 }, 0, arena)).toBe(false);
    expect(isInOwnHalf({ x: 5, y: 25 }, 0, arena)).toBe(false);
    expect(isInOwnHalf({ x: 5, y: 5 }, 0, arena)).toBe(false);
  });

  it('balance.json arenalarıyla çalışır', () => {
    for (const a of Object.values(balance.arenas)) {
      expect(isInOwnHalf({ x: a.width / 2, y: a.height }, 0, a)).toBe(true);
      expect(isInOwnHalf({ x: a.width / 2, y: 0 }, 1, a)).toBe(true);
    }
  });
});

describe('derinlik', () => {
  it('ekranda aşağıdaki önde, üst katman her zaman önde', () => {
    expect(depthFromScreenY(300)).toBeGreaterThan(depthFromScreenY(200));
    expect(depthFromScreenY(0, DepthLayer.effect)).toBeGreaterThan(depthFromScreenY(700));
    expect(depthFromScreenY(700, DepthLayer.ground)).toBeLessThan(depthFromScreenY(0));
  });
});
