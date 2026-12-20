import type { StructureSize, Vec2 } from '@microwars/shared';
import {
  ARENA_BOX,
  isoForArena,
  type ArenaSize,
  type IsoConfig,
  type ScreenBox,
} from '../iso/projection';

/**
 * Köy izdüşümü (saf). Köy döndürülerek çizilir: köy (x, y) → görünüm (y, köyGenişliği - x).
 * Böylece soldaki giriş şeridi ekranın sol altına düşer, saldırı meydandaki gibi sağ üste
 * ilerler. Görünüm alanı köyün yan yatmış hâlidir (genişlik = köy yüksekliği); izometrik
 * izdüşüm arenadakiyle aynıdır ve aynı ekran kutusuna sığar.
 */
export interface VillageSize {
  width: number;
  height: number;
}

/** Sprite sheet'te taban genişliği (w + h) * bu değer px (yarım karo genişliği). */
export const SPRITE_HALF_TILE_WIDTH = 16;

export function villageViewSize(village: VillageSize): ArenaSize {
  return { width: village.height, height: village.width };
}

export function villageToView(p: Vec2, village: VillageSize): Vec2 {
  return { x: p.y, y: village.width - p.x };
}

export function viewToVillage(v: Vec2, village: VillageSize): Vec2 {
  return { x: village.width - v.y, y: v.x };
}

export function villageIso(village: VillageSize, box: ScreenBox = ARENA_BOX): IsoConfig {
  return isoForArena(villageViewSize(village), box);
}

export function villageToScreen(
  p: Vec2,
  village: VillageSize,
  iso: IsoConfig = villageIso(village),
): Vec2 {
  const v = villageToView(p, village);
  return {
    x: iso.originX + (v.x - v.y) * iso.halfTileWidth,
    y: iso.originY + (v.x + v.y) * iso.halfTileHeight,
  };
}

export function screenToVillage(
  s: Vec2,
  village: VillageSize,
  iso: IsoConfig = villageIso(village),
): Vec2 {
  const diff = (s.x - iso.originX) / iso.halfTileWidth; // vx - vy
  const sum = (s.y - iso.originY) / iso.halfTileHeight; // vx + vy
  return viewToVillage({ x: (sum + diff) / 2, y: (sum - diff) / 2 }, village);
}

/** Yapı tabanının (merkez + boyut, köy birimi) ekrandaki dört köşesi. */
export function footprintCorners(
  center: Vec2,
  size: StructureSize,
  village: VillageSize,
  iso: IsoConfig = villageIso(village),
): Vec2[] {
  const hw = size.w / 2;
  const hh = size.h / 2;
  return [
    { x: center.x - hw, y: center.y - hh },
    { x: center.x + hw, y: center.y - hh },
    { x: center.x + hw, y: center.y + hh },
    { x: center.x - hw, y: center.y + hh },
  ].map((p) => villageToScreen(p, village, iso));
}

/**
 * Yapı sprite ölçeği: sheet'te taban (w + h) * 16 px, ekranda (w + h) * yarım karo genişliği;
 * döndürme w ile h'yi yer değiştirir, toplam aynı kalır.
 */
export function structureSpriteScale(iso: IsoConfig): number {
  return iso.halfTileWidth / SPRITE_HALF_TILE_WIDTH;
}
