import { DEFAULT_ISO, type IsoConfig } from '../iso/projection';

/**
 * Grubun dünya yarıçapı: toplam alan count adet unitRadius dairesine eşit.
 * shared/sim'de dışa açık diziliş fonksiyonu olmadığı için grup tek daire + sayı olarak çizilir.
 */
export function groupWorldRadius(count: number, unitRadius: number): number {
  return unitRadius * Math.sqrt(Math.max(count, 1));
}

/** Dünya dairesinin izometrik ekran elipsi (yarı eksenler, px). */
export function groupScreenRadii(
  worldRadius: number,
  iso: IsoConfig = DEFAULT_ISO,
): { rx: number; ry: number } {
  return {
    rx: worldRadius * iso.halfTileWidth * Math.SQRT2,
    ry: worldRadius * iso.halfTileHeight * Math.SQRT2,
  };
}
