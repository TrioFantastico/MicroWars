import { balance, type Team } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { depthFromScreenY, DepthLayer } from './depth';
import { DEFAULT_ISO, screenToWorld, worldToScreen } from './projection';
import { isInOwnHalf, zoneOf } from './zones';

const arena = { width: 40, height: 24, neutralDepth: 4 };
const teams: Team[] = [0, 1];

describe('izometrik izdüşüm', () => {
  it('iki takımda gidiş-dönüş aynı noktayı verir', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 12.5, y: 3.25 },
      { x: 40, y: 24 },
      { x: 7, y: 19 },
    ];
    for (const team of teams) {
      for (const p of points) {
        const back = screenToWorld(worldToScreen(p, team, arena), team, arena);
        expect(back.x).toBeCloseTo(p.x);
        expect(back.y).toBeCloseTo(p.y);
      }
    }
  });

  it('takım 0 köşeleri beklenen ekran konumlarına düşer', () => {
    expect(worldToScreen({ x: 0, y: 0 }, 0, arena)).toEqual({ x: 512, y: 64 });
    expect(worldToScreen({ x: 40, y: 0 }, 0, arena)).toEqual({ x: 1152, y: 384 });
    expect(worldToScreen({ x: 0, y: 24 }, 0, arena)).toEqual({ x: 128, y: 256 });
    expect(worldToScreen({ x: 40, y: 24 }, 0, arena)).toEqual({ x: 768, y: 576 });
  });

  it('takım 1 için alan çevrilir: karşı köşeler yer değiştirir', () => {
    expect(worldToScreen({ x: 40, y: 24 }, 1, arena)).toEqual({ x: 512, y: 64 });
    expect(worldToScreen({ x: 0, y: 0 }, 1, arena)).toEqual({ x: 768, y: 576 });
    expect(worldToScreen({ x: 0, y: 24 }, 1, arena)).toEqual({ x: 1152, y: 384 });
  });

  it('her iki takımın kendi yarısı ekranda aynı yere düşer', () => {
    // Takım 0 yarısı y 14-24, takım 1 yarısı y 0-10; aynalı noktalar aynı piksele gider.
    const own0 = { x: 10, y: 20 };
    const own1 = { x: arena.width - 10, y: arena.height - 20 };
    expect(worldToScreen(own1, 1, arena)).toEqual(worldToScreen(own0, 0, arena));
    expect(isInOwnHalf(own0, 0, arena)).toBe(true);
    expect(isInOwnHalf(own1, 1, arena)).toBe(true);
  });

  it('arena ekranda öngörülen kutuya sığar', () => {
    const corners = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 0, y: 24 },
      { x: 40, y: 24 },
    ].map((p) => worldToScreen(p, 0, arena, DEFAULT_ISO));
    expect(Math.min(...corners.map((c) => c.x))).toBe(128);
    expect(Math.max(...corners.map((c) => c.x))).toBe(1152);
    expect(Math.min(...corners.map((c) => c.y))).toBe(64);
    expect(Math.max(...corners.map((c) => c.y))).toBe(576);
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
