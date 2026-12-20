import type { Vec2, VillageLayout } from '@microwars/shared';
import type { IsoConfig } from '../iso/projection';
import { screenToVillage } from '../village/projection';
import { snapToTile } from './draft';

/**
 * Ekran noktası → köy noktası (saf). Köy ekranında ana kamera dönüşümsüz (zoom 1, kayma yok);
 * oyun pikseli doğrudan izdüşümün tersine girer. `grab`: yapıyı tutan noktanın merkezden
 * kayması (köy birimi), sürüklerken yapı parmağın altında kaymasın diye.
 */
export function screenToVillagePoint(
  s: Vec2,
  village: VillageLayout,
  iso: IsoConfig,
  grab: Vec2 = { x: 0, y: 0 },
): Vec2 {
  const v = screenToVillage(s, village, iso);
  return { x: v.x + grab.x, y: v.y + grab.y };
}

/** Ekran noktasından, verilen türdeki yapının karoya oturmuş merkezi. */
export function screenToTile(
  s: Vec2,
  type: string,
  village: VillageLayout,
  iso: IsoConfig,
  grab: Vec2 = { x: 0, y: 0 },
): Vec2 {
  return snapToTile(screenToVillagePoint(s, village, iso, grab), type, village);
}
