import {
  createDefaultVillage,
  type Balance,
  type FrameUnit,
  type RaidEndReason,
  type RaidInput,
  type RaidResult,
  type SimEvent,
  type StructureTypeId,
  type TransitionResult,
  type Vec2,
  type VillageLayout,
} from '@microwars/shared';
import type { EntryLane } from '../village/VillageView';

/** Antrenman baskını: geçiş sonucu + varsayılan köy. */
export function buildLocalRaidInput(
  seed: number,
  attacker: TransitionResult,
  balance: Balance,
): RaidInput {
  return { seed, attacker, village: createDefaultVillage(balance) };
}

/**
 * Bırakma noktası geçerli mi (UI ön kontrolü; sim de aynı kuralla yok sayar):
 * giriş şeridinde (x minX..maxX) ve köy yüksekliği içinde, alt çubuğun üstünde değil.
 */
export function isValidDrop(
  p: Vec2,
  lane: EntryLane,
  village: { height: number },
  overBar: boolean,
): boolean {
  return !overBar && p.x >= lane.minX && p.x <= lane.maxX && p.y >= 0 && p.y <= village.height;
}

/**
 * Slot kartındaki yaşayan asker sayısı: bırakılmadıysa geçişten gelen asker sayısı,
 * bırakıldıysa karedeki canlı birimler.
 */
export function slotAlive(
  attacker: TransitionResult,
  dropped: ReadonlySet<number>,
  units: readonly FrameUnit[],
): number[] {
  return attacker.slots.map((s) => {
    if (!dropped.has(s.slot)) return s.units.length;
    let n = 0;
    for (const u of units) if (u.slot === s.slot && u.state !== 'dead') n++;
    return n;
  });
}

/** Savunma atışının görseli: anlık atışta iz, gecikmeli atışta (havan) yalnızca isabet. */
export type StructureShot = {
  structureId: string;
  targetId: number;
  kind: 'tracer' | 'impact';
};

/**
 * Yapıdan birime hasar olayını atış görseline çevirir. Sim atış anını olay olarak vermez:
 * impactDelay > 0 olan savunmalarda olay isabet anındadır, yalnızca isabet gösterilir.
 */
export function structureShot(
  e: SimEvent,
  typeOf: (structureId: string) => StructureTypeId | undefined,
  balance: Balance,
): StructureShot | null {
  if (e.type !== 'damage' || typeof e.sourceId !== 'string' || typeof e.targetId !== 'number') {
    return null;
  }
  const type = typeOf(e.sourceId);
  const attack = type ? balance.defenses[type]?.attack : undefined;
  if (!attack) return null;
  return {
    structureId: e.sourceId,
    targetId: e.targetId,
    kind: attack.impactDelay > 0 ? 'impact' : 'tracer',
  };
}

export interface RaidSummary {
  destroyed: StructureTypeId[];
  totalDamage: number;
  loot: { gold: number; wood: number };
}

/** Baskın Sonucu ekranı için RaidResult özeti (yapı türleri köyden). */
export function raidSummary(result: RaidResult, village: VillageLayout): RaidSummary {
  const typeById = new Map(village.structures.map((s) => [s.id, s.type]));
  let totalDamage = 0;
  for (const v of Object.values(result.structureDamage)) totalDamage += v;
  return {
    destroyed: result.destroyedStructureIds.map((id) => typeById.get(id) ?? id),
    totalDamage,
    loot: { gold: result.loot.gold, wood: result.loot.wood },
  };
}

export function raidEndReasonText(reason: RaidEndReason): string {
  switch (reason) {
    case 'allDestroyed':
      return 'Köydeki tüm yapılar yıkıldı.';
    case 'attackersDead':
      return 'Baskın birliklerin tükendi.';
    case 'retreat':
      return 'Geri çekildin.';
    case 'timeout':
    default:
      return 'Baskın süresi doldu.';
  }
}
