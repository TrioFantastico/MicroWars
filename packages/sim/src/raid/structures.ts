import {
  applyLevel,
  type Balance,
  type BuildingStats,
  type DefenseStats,
  type StructureTypeId,
  type VillageLayout,
} from '@microwars/shared';
import type { Point } from '../spatial.js';

export type DefenseAttack = NonNullable<DefenseStats['attack']>;

export interface RaidStructure {
  id: string;
  type: StructureTypeId;
  /** Dikdörtgenin merkezi. */
  x: number;
  y: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  maxHp: number;
  hp: number;
  destroyed: boolean;
  /** Seviye uygulanmış saldırı; yalnız saldıran savunmalarda. */
  attack: DefenseAttack | undefined;
  /** Sonraki atışa kalan tick. */
  cooldown: number;
  /** Yalnız binalarda (belediye, kaynak tesisi). */
  building: BuildingStats | undefined;
  /** Verilen toplam hasar (yapının canıyla sınırlı). */
  damageTaken: number;
  /** Şimdiye kadar verilen ganimet (loot olaylarının toplamı). */
  looted: number;
}

/** Köy yapılarını baskın yapısına çevirir (köy sırasıyla). Savunma seviyesi applyLevel ile. */
export function createStructures(village: VillageLayout, balance: Balance): RaidStructure[] {
  return village.structures.map((s) => {
    const defense = balance.defenses[s.type];
    const building = balance.buildings[s.type];
    const stats = defense ? applyLevel(defense, s.level, balance) : building;
    if (!stats) throw new Error(`bilinmeyen yapı türü: ${s.type}`);
    return {
      id: s.id,
      type: s.type,
      x: s.x,
      y: s.y,
      left: s.x - stats.size.w / 2,
      right: s.x + stats.size.w / 2,
      top: s.y - stats.size.h / 2,
      bottom: s.y + stats.size.h / 2,
      maxHp: stats.hp,
      hp: stats.hp,
      destroyed: false,
      attack: defense ? (stats as DefenseStats).attack : undefined,
      cooldown: 0,
      building: defense ? undefined : building,
      damageTaken: 0,
      looted: 0,
    };
  });
}

export const isResource = (s: RaidStructure): boolean => s.building?.role === 'resource';

/**
 * Kaynak tesisinin ham ganimeti: min(hasar, azami can) / azami can * lootAtFullDestruction,
 * aşağı yuvarlanır (Resources tam sayıdır). Diğer yapılar 0.
 */
export function lootOf(s: RaidStructure): number {
  if (s.building?.role !== 'resource') return 0;
  return Math.floor(
    (Math.min(s.damageTaken, s.maxHp) / s.maxHp) * s.building.lootAtFullDestruction,
  );
}

/** Yapı dikdörtgeninin p'ye en yakın noktası (p içerideyse kendisi). */
export function nearestPoint(s: RaidStructure, p: Point): Point {
  return {
    x: Math.min(s.right, Math.max(s.left, p.x)),
    y: Math.min(s.bottom, Math.max(s.top, p.y)),
  };
}

/** p ile yapı dikdörtgeni arasındaki mesafenin karesi. */
export function distanceSqToStructure(s: RaidStructure, p: Point): number {
  const q = nearestPoint(s, p);
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  return dx * dx + dy * dy;
}
