import type { Team, Vec2 } from '@microwars/shared';

/**
 * 2:1 izometrik izdüşüm. 1 mantıksal birim = 32x16 px karo.
 * ekranX = originX + (x - y) * halfTileWidth
 * ekranY = originY + (x + y) * halfTileHeight
 * Saf fonksiyonlar; Phaser'a bağlı değil.
 */
export interface IsoConfig {
  originX: number;
  originY: number;
  halfTileWidth: number;
  halfTileHeight: number;
}

/** 40x24 arena ekranda x 128-1152, y 64-576 aralığına oturur; üst 64 / alt 144 px UI'a kalır. */
export const DEFAULT_ISO: IsoConfig = {
  originX: 512,
  originY: 64,
  halfTileWidth: 16,
  halfTileHeight: 8,
};

/** Arena ölçüleri (balance.arenas'tan). */
export interface ArenaSize {
  width: number;
  height: number;
}

/**
 * Takım 1 oyuncusu alanı çevrilmiş görür: (genişlik - x, yükseklik - y).
 * Böylece her oyuncunun kendi yarısı ekranın aynı yerine düşer.
 */
export function toViewSpace(p: Vec2, team: Team, arena: ArenaSize): Vec2 {
  return team === 0 ? { x: p.x, y: p.y } : { x: arena.width - p.x, y: arena.height - p.y };
}

export function worldToScreen(
  p: Vec2,
  team: Team,
  arena: ArenaSize,
  iso: IsoConfig = DEFAULT_ISO,
): Vec2 {
  const v = toViewSpace(p, team, arena);
  return {
    x: iso.originX + (v.x - v.y) * iso.halfTileWidth,
    y: iso.originY + (v.x + v.y) * iso.halfTileHeight,
  };
}

export function screenToWorld(
  s: Vec2,
  team: Team,
  arena: ArenaSize,
  iso: IsoConfig = DEFAULT_ISO,
): Vec2 {
  const diff = (s.x - iso.originX) / iso.halfTileWidth; // x - y
  const sum = (s.y - iso.originY) / iso.halfTileHeight; // x + y
  // Çevirme kendi tersidir.
  return toViewSpace({ x: (sum + diff) / 2, y: (sum - diff) / 2 }, team, arena);
}
