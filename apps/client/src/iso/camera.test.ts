import { describe, expect, it } from 'vitest';
import { balance } from '@microwars/shared';
import {
  cameraToScreen,
  focusView,
  ownHalfBounds,
  PLACEMENT_ZOOM,
  screenToCamera,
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
