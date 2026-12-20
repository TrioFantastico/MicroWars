import { describe, expect, it } from 'vitest';
import type { VillageLayout } from '@microwars/shared';
import { villageIso, villageToScreen } from '../village/projection';
import { screenToTile, screenToVillagePoint } from './tilePick';

const village: VillageLayout = { width: 30, height: 20, structures: [] };
const box = { left: 20, top: 80, width: 960, height: 480 };
const iso = villageIso(village, box);

describe('ekran → köy karosu', () => {
  it('ters(ileri(p)) = p', () => {
    for (const p of [
      { x: 0, y: 0 },
      { x: 3.25, y: 17.5 },
      { x: 22, y: 10 },
      { x: 30, y: 20 },
    ]) {
      const back = screenToVillagePoint(villageToScreen(p, village, iso), village, iso);
      expect(back.x).toBeCloseTo(p.x, 9);
      expect(back.y).toBeCloseTo(p.y, 9);
    }
  });

  it('tutma kayması eklenir', () => {
    const s = villageToScreen({ x: 10, y: 5 }, village, iso);
    const p = screenToVillagePoint(s, village, iso, { x: 0.5, y: -1 });
    expect(p.x).toBeCloseTo(10.5, 9);
    expect(p.y).toBeCloseTo(4, 9);
  });

  it('karoya oturmuş merkez kendine döner, taban içindeki nokta aynı karoya oturur', () => {
    const center = { x: 17, y: 7 };
    expect(
      screenToTile(villageToScreen(center, village, iso), 'okcu_kulesi', village, iso),
    ).toEqual(center);
    const near = villageToScreen({ x: 17.4, y: 6.6 }, village, iso);
    expect(screenToTile(near, 'okcu_kulesi', village, iso)).toEqual(center);
  });
});
