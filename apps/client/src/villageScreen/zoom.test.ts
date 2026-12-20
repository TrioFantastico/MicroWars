import { describe, expect, it } from 'vitest';
import type { Vec2, VillageLayout, VillageStructure } from '@microwars/shared';
import {
  cameraToScreen,
  clampView,
  cssToCamera,
  FULL_VIEW,
  screenToCamera,
  type CameraView,
} from '../iso/camera';
import { footprintCorners, villageIso, villageToScreen } from '../village/projection';
import { createDraft, inFootprint, moveDefense } from './draft';
import { pickAt, rectContains, spriteHit } from './structurePick';
import { screenToTile, screenToVillagePoint } from './tilePick';

/** Köy ekranının görünür alanı ve köy kutusu. */
const vp = { width: 1280, height: 720, topBar: 64, bottomBar: 96, rightBar: 260 };
const box = { left: 16, top: 97, width: 988, height: 494 };
const village: VillageLayout = {
  width: 30,
  height: 20,
  structures: [
    { id: 'kule', type: 'okcu_kulesi', x: 15, y: 10 },
    { id: 'maden', type: 'altin_madeni', x: 17.5, y: 8.5 },
  ],
};
const iso = villageIso(village, box);
const plane = (p: Vec2) => villageToScreen(p, village, iso);

const views: [string, CameraView][] = [
  ['tam görünüm', FULL_VIEW(vp)],
  ['x1.7 sola kaymış', clampView({ zoom: 1.7, centerX: 420, centerY: 330 }, vp)],
  ['x2.5 sağ alta kaymış', clampView({ zoom: 2.5, centerX: 700, centerY: 420 }, vp)],
];

describe.each(views)('köy ekranı kamerası: %s', (_name, view) => {
  /** Düzlemdeki nokta → ekranda basılan yer → sahnenin kullandığı nokta. */
  const press = (onPlane: Vec2) => screenToCamera(cameraToScreen(onPlane, view, vp), view, vp);

  it('ekran → köy noktası kamerayı hesaba katar', () => {
    for (const p of [
      { x: 0, y: 0 },
      { x: 15, y: 10 },
      { x: 29.5, y: 3.25 },
    ]) {
      const back = screenToVillagePoint(press(plane(p)), village, iso);
      expect(back.x).toBeCloseTo(p.x, 9);
      expect(back.y).toBeCloseTo(p.y, 9);
    }
  });

  it('sürükleme: tutulan nokta parmağın altında kalır, karoya oturur', () => {
    const draft = createDraft(village);
    const tower = draft.structures[0]!;
    const held = { x: tower.x + 0.7, y: tower.y - 0.4 };
    const start = cameraToScreen(plane(held), view, vp);
    const grabAt = screenToVillagePoint(screenToCamera(start, view, vp), village, iso);
    const grab = { x: tower.x - grabAt.x, y: tower.y - grabAt.y };
    // Parmak ekranda 3 karo sağa, 2 karo aşağı (köy biriminde) kadar gider; 0.3 karo sapmayla.
    const to = cameraToScreen(plane({ x: held.x + 3.3, y: held.y + 2.2 }), view, vp);
    const target = screenToTile(screenToCamera(to, view, vp), tower.type, village, iso, grab);
    expect(target).toEqual({ x: 18, y: 12 });
    const moved = moveDefense(draft, tower.id, target).structures[0]!;
    expect({ x: moved.x, y: moved.y }).toEqual({ x: 18, y: 12 });
  });

  // Kule önde (büyük derinlik); görseli 64 px kare, üst yarısı saydam, alt yarısı dolu.
  const SIDE = 64;
  const depth = { kule: 2, maden: 1 } as Record<string, number>;
  const candidate = (s: VillageStructure, p: Vec2) => {
    const base = plane(s);
    const bounds = {
      left: base.x - SIDE / 2,
      right: base.x + SIDE / 2,
      top: base.y - SIDE,
      bottom: base.y,
    };
    const solid = (_x: number, y: number) => (s.id === 'kule' && y >= 32 ? 255 : 0);
    return {
      id: s.id,
      inFootprint: inFootprint(s, screenToVillagePoint(p, village, iso)),
      visualHit: (q: Vec2) => spriteHit({ bounds, frameSize: SIDE }, q, solid),
      depth: depth[s.id]!,
    };
  };
  const pick = (onPlane: Vec2, badges: Parameters<typeof pickAt>[1] = [], minBadge = 0) => {
    const p = press(onPlane);
    return pickAt(
      p,
      badges,
      village.structures.map((s) => candidate(s, p)),
      minBadge,
    );
  };

  it('seçim sırası: öndekinin dolu pikseli, saydamsa taban', () => {
    const tower = plane({ x: 15, y: 10 });
    const mine = plane({ x: 17.5, y: 8.5 });
    // Madenin tabanında ama kulenin karesinin içinde iki nokta: dolu yarı ve saydam yarı.
    const inMine = (p: Vec2) =>
      inFootprint(village.structures[1]!, screenToVillagePoint(p, village, iso));
    const solid = { x: tower.x, y: tower.y - 20 };
    expect(pick(solid)).toBe('kule');
    const clear = { x: mine.x, y: mine.y };
    expect(inMine(clear)).toBe(true);
    expect(
      rectContains(
        { left: tower.x - 32, right: tower.x + 32, top: tower.y - 64, bottom: tower.y - 32 },
        clear,
      ),
    ).toBe(true);
    expect(pick(clear)).toBe('maden');
    expect(pick(plane({ x: 3, y: 3 }))).toBeUndefined();
  });

  it('rozet önce: dokunma alanı ekranda 44 CSS px kare kalır', () => {
    const tower = village.structures[0]!;
    const front = footprintCorners(tower, { w: 2, h: 2 }, village, iso).reduce((a, b) =>
      b.y > a.y ? b : a,
    );
    const bounds = { left: front.x - 4, right: front.x + 4, top: front.y - 8, bottom: front.y };
    // Rozet arkadaki madenin; kulenin dolu görseli üstünü örter.
    const badges = [{ id: 'maden', bounds, depth: 1 }];
    const center = { x: front.x, y: front.y - 4 };
    for (const displayScale of [0.8, 1, 2]) {
      const min = cssToCamera(44, view.zoom, displayScale);
      /** Merkezden ekranda css piksel yukarı. */
      const above = (css: number) => {
        const s = cameraToScreen(center, view, vp);
        return screenToCamera({ x: s.x, y: s.y - css * displayScale }, view, vp);
      };
      expect(pick(center, badges, min)).toBe('maden');
      expect(pick(above(21.5), badges, min)).toBe('maden');
      expect(pick(above(22.5), badges, min)).not.toBe('maden');
    }
  });
});
