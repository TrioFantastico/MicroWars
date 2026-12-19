import type { Team, Vec2 } from '@microwars/shared';

/** Bölge sınırları için gereken arena alanları (balance.arenas). */
export interface ArenaZones {
  width: number;
  height: number;
  neutralDepth: number;
}

export type Zone = 'own' | 'enemy' | 'neutral';

/** Takım 0 alt yarı (y ≥ (H+N)/2), takım 1 üst yarı (y ≤ (H-N)/2), arası tarafsız. */
function halfOf(y: number, arena: ArenaZones): Team | null {
  if (y >= (arena.height + arena.neutralDepth) / 2) return 0;
  if (y <= (arena.height - arena.neutralDepth) / 2) return 1;
  return null;
}

/** Mantıksal y'nin bu takıma göre bölgesi. */
export function zoneOf(y: number, team: Team, arena: ArenaZones): Zone {
  const half = halfOf(y, arena);
  if (half === null) return 'neutral';
  return half === team ? 'own' : 'enemy';
}

/**
 * Nokta takımın kendi yarı alanında mı (sınırlar dahil).
 * Yalnızca görsel geri bildirim içindir; yerleşimi sunucu doğrular.
 */
export function isInOwnHalf(p: Vec2, team: Team, arena: ArenaZones): boolean {
  return (
    p.x >= 0 &&
    p.x <= arena.width &&
    p.y >= 0 &&
    p.y <= arena.height &&
    zoneOf(p.y, team, arena) === 'own'
  );
}
