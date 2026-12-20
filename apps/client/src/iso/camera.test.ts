import { describe, expect, it } from 'vitest';
import { balance } from '@microwars/shared';
import {
  cameraToScreen,
  clampView,
  FULL_VIEW,
  focusView,
  isDoubleTap,
  ownHalfBounds,
  panView,
  pinchView,
  PLACEMENT_ZOOM,
  screenToCamera,
  wheelView,
  ZOOM_RANGE,
  type CameraView,
  type Viewport,
} from './camera';
import { isoForArena, screenToWorld, worldToScreen } from './projection';

const arena = Object.values(balance.arenas)[0]!;
const iso = isoForArena(arena);
const vp: Viewport = { width: 1280, height: 720, topBar: 64, bottomBar: 144 };

describe('yerleşim kamerası', () => {
  it.each([0, 1] as const)('takım %i: kendi yarı ~1.45x, şeritlerle çakışmaz', (team) => {
    const b = ownHalfBounds(arena, team, iso);
    const view = focusView(b, vp);
    expect(view.zoom).toBeLessThanOrEqual(PLACEMENT_ZOOM);
    expect(view.zoom).toBeGreaterThan(1.3);
    const tl = cameraToScreen({ x: b.left, y: b.top }, view, vp);
    const br = cameraToScreen({ x: b.right, y: b.bottom }, view, vp);
    expect(tl.y).toBeGreaterThanOrEqual(vp.topBar - 1e-9);
    expect(br.y).toBeLessThanOrEqual(vp.height - vp.bottomBar + 1e-9);
    expect(tl.x).toBeGreaterThanOrEqual(0);
    expect(br.x).toBeLessThanOrEqual(vp.width);
  });

  it('sürükle-bırak: ekran noktası kameraya göre doğru dünya noktasına çevrilir', () => {
    const team = 0;
    const view = focusView(ownHalfBounds(arena, team, iso), vp);
    const world = { x: 7.5, y: 31.25 };
    const screen = cameraToScreen(worldToScreen(world, team, arena, iso), view, vp);
    const back = screenToWorld(screenToCamera(screen, view, vp), team, arena, iso);
    expect(back.x).toBeCloseTo(world.x, 9);
    expect(back.y).toBeCloseTo(world.y, 9);
    // Zoom 1 ve merkezde görünüm: ekran = dünya.
    const full = { zoom: 1, centerX: 640, centerY: 360 };
    expect(screenToCamera({ x: 100, y: 200 }, full, vp)).toEqual({ x: 100, y: 200 });
  });

  it('dar bantta zoom sığacak kadar düşer', () => {
    const b = { left: 0, right: 100, top: 0, bottom: 400 };
    expect(focusView(b, vp).zoom).toBeCloseTo((720 - 64 - 144) / 400, 9);
  });
});

describe('yerleşimde elle yakınlaştırma', () => {
  const full = FULL_VIEW(vp);
  const mid: CameraView = { zoom: 1.5, centerX: 640, centerY: 360 };
  /** Şeritler arasındaki bant tam görünümün gösterdiği alanın içinde mi. */
  const expectInside = (view: CameraView) => {
    const tl = screenToCamera({ x: 0, y: vp.topBar }, view, vp);
    const br = screenToCamera({ x: vp.width, y: vp.height - vp.bottomBar }, view, vp);
    expect(tl.x).toBeGreaterThanOrEqual(-1e-6);
    expect(tl.y).toBeGreaterThanOrEqual(vp.topBar - 1e-6);
    expect(br.x).toBeLessThanOrEqual(vp.width + 1e-6);
    expect(br.y).toBeLessThanOrEqual(vp.height - vp.bottomBar + 1e-6);
  };

  it.each([0, 1] as const)('takım %i: sınır başlangıç zoomunu değiştirmez', (team) => {
    const start = focusView(ownHalfBounds(arena, team, iso), vp);
    const view = clampView(start, vp);
    expect(view.zoom).toBe(start.zoom);
    expect(Math.abs(view.centerX - start.centerX)).toBeLessThan(1e-6);
    expect(Math.abs(view.centerY - start.centerY)).toBeLessThan(10);
    expectInside(view);
  });

  it('parmaklar açılınca yakınlaşır, ortadaki nokta parmakların altında kalır', () => {
    const from = [
      { x: 600, y: 300 },
      { x: 700, y: 300 },
    ] as const;
    const to = [
      { x: 590, y: 310 },
      { x: 730, y: 310 },
    ] as const;
    const view = pinchView(mid, from, to, vp);
    expect(view.zoom).toBeCloseTo(1.5 * 1.4, 9);
    const held = screenToCamera({ x: 650, y: 300 }, mid, vp);
    const now = cameraToScreen(held, view, vp);
    expect(now.x).toBeCloseTo(660, 6);
    expect(now.y).toBeCloseTo(310, 6);
  });

  it('iki parmak birlikte kayınca yalnız kaydırır', () => {
    const from = [
      { x: 600, y: 300 },
      { x: 700, y: 300 },
    ] as const;
    const to = [
      { x: 630, y: 280 },
      { x: 730, y: 280 },
    ] as const;
    const view = pinchView(mid, from, to, vp);
    expect(view.zoom).toBeCloseTo(mid.zoom, 9);
    expect(view.centerX).toBeCloseTo(mid.centerX - 30 / mid.zoom, 9);
    expect(view.centerY).toBeCloseTo(mid.centerY + 20 / mid.zoom, 9);
  });

  it('zoom 1-2.5 arasında kalır, kamera harita dışına çıkmaz; zoom 1 tam görünümdür', () => {
    expect([ZOOM_RANGE.min, ZOOM_RANGE.max]).toEqual([1, 2.5]);
    for (const zoom of [0.2, 1, 1.45, 2, 9])
      for (const centerX of [-5000, 640, 5000])
        for (const centerY of [-5000, 360, 5000]) {
          const view = clampView({ zoom, centerX, centerY }, vp);
          expect(view.zoom).toBeGreaterThanOrEqual(1);
          expect(view.zoom).toBeLessThanOrEqual(2.5);
          expectInside(view);
        }
    const out = clampView({ zoom: 0.3, centerX: 0, centerY: 0 }, vp);
    expect(out.centerX).toBeCloseTo(full.centerX, 9);
    expect(out.centerY).toBeCloseTo(full.centerY, 9);
    // Aynı noktaya inen parmaklar (uzaklık 0) bozuk görünüm üretmez.
    const p = { x: 640, y: 320 };
    expect(Number.isFinite(pinchView(mid, [p, p], [p, p], vp).centerX)).toBe(true);
  });

  it('kaydırma: tutulan nokta imleçte kalır, zoom aynı, harita sınırında durur', () => {
    const from = { x: 600, y: 300 };
    const to = { x: 540, y: 330 };
    const view = panView(mid, from, to, vp);
    expect(view.zoom).toBe(mid.zoom);
    const held = cameraToScreen(screenToCamera(from, mid, vp), view, vp);
    expect(held.x).toBeCloseTo(to.x, 6);
    expect(held.y).toBeCloseTo(to.y, 6);
    expectInside(panView(mid, from, { x: 9000, y: -9000 }, vp));
  });

  it('sağ panel: görünen alan panelin solunda kalır, zoom 1 yine tam görünüm', () => {
    const panel = { ...vp, rightBar: 260 };
    for (const centerX of [-5000, 5000]) {
      const view = clampView({ zoom: 2, centerX, centerY: 360 }, panel);
      const left = screenToCamera({ x: 0, y: 360 }, view, panel).x;
      const right = screenToCamera({ x: vp.width - 260, y: 360 }, view, panel).x;
      expect(left).toBeGreaterThanOrEqual(-1e-6);
      expect(right).toBeLessThanOrEqual(vp.width - 260 + 1e-6);
    }
    const out = clampView({ zoom: 1, centerX: 99, centerY: 99 }, panel);
    expect(out.centerX).toBeCloseTo(full.centerX, 9);
    expect(out.centerY).toBeCloseTo(full.centerY, 9);
  });

  it('tekerlek: imlecin altındaki nokta kalır, geri çevirince aynı zoom', () => {
    const at = { x: 700, y: 330 };
    const near = wheelView(mid, at, -100, vp);
    expect(near.zoom).toBeGreaterThan(mid.zoom);
    const before = screenToCamera(at, mid, vp);
    const after = screenToCamera(at, near, vp);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
    expect(wheelView(near, at, 100, vp).zoom).toBeCloseTo(mid.zoom, 9);
  });

  it('çift dokunuş: yakın ve hızlı', () => {
    const first = { x: 100, y: 100, at: 1000 };
    expect(isDoubleTap(null, first, 1)).toBe(false);
    expect(isDoubleTap(first, { x: 110, y: 100, at: 1200 }, 1)).toBe(true);
    expect(isDoubleTap(first, { x: 110, y: 100, at: 1400 }, 1)).toBe(false);
    expect(isDoubleTap(first, { x: 145, y: 100, at: 1200 }, 1)).toBe(false);
    // Telefonda 45 oyun pikseli 25 CSS pikselidir.
    expect(isDoubleTap(first, { x: 145, y: 100, at: 1200 }, 1.8)).toBe(true);
  });
});
