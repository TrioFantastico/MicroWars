import type { IsoConfig } from '../iso/projection';

/**
 * Grubun dünya yarıçapı: toplam alan count adet unitRadius dairesine eşit.
 * Yerleşimde dokunma alanı ve gölge boyutu için; askerler previewFormation ile çizilir.
 */
export function groupWorldRadius(count: number, unitRadius: number): number {
  return unitRadius * Math.sqrt(Math.max(count, 1));
}

/** Dünya dairesinin izometrik ekran elipsi (yarı eksenler, px). */
export function groupScreenRadii(worldRadius: number, iso: IsoConfig): { rx: number; ry: number } {
  return {
    rx: worldRadius * iso.halfTileWidth * Math.SQRT2,
    ry: worldRadius * iso.halfTileHeight * Math.SQRT2,
  };
}
