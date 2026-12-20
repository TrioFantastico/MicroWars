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

/** Arena ölçüleri (balance.arenas'tan). */
export interface ArenaSize {
  width: number;
  height: number;
}

/** Ekrandaki dikdörtgen kutu (px). */
export interface ScreenBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Arenanın ekranda oturduğu kutu (px): üst 64 / alt 144 px UI'a kalır. Oran 2:1. */
export const ARENA_BOX = { left: 128, top: 64, width: 1024, height: 512 } as const;

/**
 * Arena ölçüsünden izdüşüm: elmasın genişliği (W+H)*halfTileWidth, yüksekliği
 * (W+H)*halfTileHeight kutuyu tam doldurur; sol köşe (0,H) kutunun soluna, üst köşe (0,0)
 * kutunun üstüne düşer. Arena 24x40 → originX 768 (karo 32x16); yatay 40x24 olsaydı 512.
 * Takım 1 görünümü de aynı ölçüyü kullanır (çevirme ölçüyü değiştirmez).
 */
export function isoForArena(arena: ArenaSize, box: ScreenBox = ARENA_BOX): IsoConfig {
  const span = arena.width + arena.height;
  const halfTileWidth = box.width / span;
  const halfTileHeight = box.height / span;
  return {
    originX: box.left + arena.height * halfTileWidth,
    originY: box.top,
    halfTileWidth,
    halfTileHeight,
  };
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
  iso: IsoConfig = isoForArena(arena),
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
  iso: IsoConfig = isoForArena(arena),
): Vec2 {
  const diff = (s.x - iso.originX) / iso.halfTileWidth; // x - y
  const sum = (s.y - iso.originY) / iso.halfTileHeight; // x + y
  // Çevirme kendi tersidir.
  return toViewSpace({ x: (sum + diff) / 2, y: (sum - diff) / 2 }, team, arena);
}
