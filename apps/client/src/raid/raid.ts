import {
  createDefaultVillage,
  type Balance,
  type FrameStructure,
  type FrameUnit,
  type RaidEndReason,
  type RaidInput,
  type RaidOrderTarget,
  type RaidResult,
  type SimEvent,
  type SimFrame,
  type StructureSize,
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
 * Sancak emri motorda kabul edilir mi (sim'in kuralının aynası; komut bir sonraki tick'te, son
 * karedeki durumla değerlendirilir): hak kalmış, slotun sahada canlı birimi var, hedef yıkılmamış
 * yapı veya köy içi nokta. Kabul edilmeyen emir yollanmaz ve hak düşmez.
 */
export function orderAccepted(
  frame: Pick<SimFrame, 'units' | 'structures'> | null,
  slot: number,
  target: RaidOrderTarget,
  village: { width: number; height: number },
  ordersLeft: number,
): boolean {
  if (!frame || ordersLeft <= 0) return false;
  if (!frame.units.some((u) => u.slot === slot && u.state !== 'dead')) return false;
  if (target.kind === 'structure') {
    return frame.structures.some((s) => s.id === target.structureId && !s.destroyed);
  }
  const { x, y } = target;
  return x >= 0 && x <= village.width && y >= 0 && y <= village.height;
}

/** Köy noktasındaki yıkılmamış yapı (taban dikdörtgeni, merkez x/y); yoksa undefined. */
export function structureAt(
  p: Vec2,
  structures: readonly FrameStructure[],
  sizeOf: (type: StructureTypeId) => StructureSize,
): FrameStructure | undefined {
  return structures.find((s) => {
    if (s.destroyed) return false;
    const { w, h } = sizeOf(s.type);
    return Math.abs(p.x - s.x) <= w / 2 && Math.abs(p.y - s.y) <= h / 2;
  });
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
