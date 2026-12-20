import { describe, expect, it } from 'vitest';
import { ARENA_BOX } from '../iso/projection';
import {
  footprintCorners,
  screenToVillage,
  structureSpriteScale,
  viewToVillage,
  villageIso,
  villageToScreen,
  villageToView,
  villageViewSize,
} from './projection';

const village = { width: 30, height: 20 };
const iso = villageIso(village);
const EPS = 1e-9;

describe('köy izdüşümü', () => {
  it('köy (x, y) görünümde (y, genişlik - x) olur ve geri döner', () => {
    expect(villageViewSize(village)).toEqual({ width: 20, height: 30 });
    expect(villageToView({ x: 2, y: 5 }, village)).toEqual({ x: 5, y: 28 });
    expect(viewToVillage({ x: 5, y: 28 }, village)).toEqual({ x: 2, y: 5 });
  });

  it('ekran dönüşümü iki yönlü', () => {
    for (const p of [
      { x: 0, y: 0 },
      { x: 1.5, y: 10 },
      { x: 22, y: 10 },
      { x: 30, y: 20 },
    ]) {
      const back = screenToVillage(villageToScreen(p, village, iso), village, iso);
      expect(back.x).toBeCloseTo(p.x, 9);
      expect(back.y).toBeCloseTo(p.y, 9);
    }
  });

  it('köy arenayla aynı ekran kutusuna sığar ve kutuyu doldurur', () => {
    const corners = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 20 },
      { x: 0, y: 20 },
    ].map((p) => villageToScreen(p, village, iso));
    const xs = corners.map((c) => c.x);
    const ys = corners.map((c) => c.y);
    expect(Math.min(...xs)).toBeCloseTo(ARENA_BOX.left, 6);
    expect(Math.max(...xs)).toBeCloseTo(ARENA_BOX.left + ARENA_BOX.width, 6);
    expect(Math.min(...ys)).toBeCloseTo(ARENA_BOX.top, 6);
    expect(Math.max(...ys)).toBeCloseTo(ARENA_BOX.top + ARENA_BOX.height, 6);
  });

  it('giriş şeridi sol altta, saldırı yönü sağ üste', () => {
    const cx = ARENA_BOX.left + ARENA_BOX.width / 2;
    const cy = ARENA_BOX.top + ARENA_BOX.height / 2;
    const lane = villageToScreen({ x: 1.5, y: 10 }, village, iso);
    expect(lane.x).toBeLessThan(cx);
    expect(lane.y).toBeGreaterThan(cy);
    const a = villageToScreen({ x: 10, y: 10 }, village, iso);
    const b = villageToScreen({ x: 11, y: 10 }, village, iso);
    expect(b.x - a.x).toBeGreaterThan(EPS);
    expect(b.y - a.y).toBeLessThan(-EPS);
  });

  it('taban köşeleri ve sprite ölçeği yarım karo genişliğinden', () => {
    const corners = footprintCorners({ x: 10, y: 10 }, { w: 2, h: 2 }, village, iso);
    const xs = corners.map((c) => c.x);
    // Taban genişliği (w + h) * yarım karo genişliği.
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(4 * iso.halfTileWidth, 9);
    expect(structureSpriteScale(iso)).toBeCloseTo(iso.halfTileWidth / 16, 12);
  });
});
