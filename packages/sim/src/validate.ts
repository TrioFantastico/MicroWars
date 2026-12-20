import type {
  Balance,
  ChampionId,
  Level,
  Placement,
  SquadSlot,
  Team,
  VillageLayout,
  VillageStructure,
} from '@microwars/shared';

// İstemciden gelen güvenilmez girdinin kural denetimi. Sınırlar yalnızca balance'tan okunur.

/** value, yalnızca bilinen alanları taşıyan temizlenmiş kopyadır. */
export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

/** Kadro: tam slotCount şampiyon, hepsi tanımlı, aynı şampiyon en fazla maxSameChampion kez. */
export function validateSquad(squad: unknown, balance: Balance): ValidationResult<ChampionId[]> {
  const { slotCount, maxSameChampion } = balance.squad;
  if (!Array.isArray(squad) || squad.length !== slotCount) {
    return fail(`kadro ${slotCount} slot olmalı`);
  }
  const counts = new Map<ChampionId, number>();
  for (const id of squad as unknown[]) {
    if (typeof id !== 'string' || !Object.hasOwn(balance.champions, id)) {
      return fail(`bilinmeyen şampiyon: ${String(id)}`);
    }
    const count = (counts.get(id) ?? 0) + 1;
    if (count > maxSameChampion)
      return fail(`aynı şampiyon en fazla ${maxSameChampion} slot: ${id}`);
    counts.set(id, count);
  }
  return { ok: true, value: [...(squad as ChampionId[])] };
}

export interface PlacementContext {
  squad: readonly SquadSlot[];
  team: Team;
  arenaId: string;
}

/**
 * Yerleşim: her grup oyuncunun yarı alanında (dünya koordinatı, sınırlar dahil) ve slot
 * başına toplam asker kapasiteyi aşmaz. Eksik yerleşim geçerlidir; kalanlar varsayılan sıraya konur.
 */
export function validatePlacements(
  placements: unknown,
  { squad, team, arenaId }: PlacementContext,
  balance: Balance,
): ValidationResult<Placement[]> {
  const arena = balance.arenas[arenaId];
  if (!arena) throw new Error(`bilinmeyen arena: ${arenaId}`);
  if (!Array.isArray(placements)) return fail('yerleşim listesi bekleniyor');

  const halfDepth = (arena.height - arena.neutralDepth) / 2;
  const minY = team === 0 ? arena.height - halfDepth : 0;
  const maxY = minY + halfDepth;
  const placedBySlot = new Map<number, number>();
  const value: Placement[] = [];

  for (const item of placements as unknown[]) {
    if (typeof item !== 'object' || item === null) return fail('geçersiz yerleşim grubu');
    const { slot, x, y, count } = item as Partial<Record<keyof Placement, unknown>>;

    const squadSlot = typeof slot === 'number' ? squad[slot] : undefined;
    if (typeof slot !== 'number' || !squadSlot) return fail(`geçersiz slot: ${String(slot)}`);
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) {
      return fail(`geçersiz asker sayısı (slot ${slot})`);
    }
    const champion = balance.champions[squadSlot.championId];
    if (!champion) throw new Error(`bilinmeyen şampiyon: ${squadSlot.championId}`);
    const placed = (placedBySlot.get(slot) ?? 0) + count;
    if (placed > champion.capacity) {
      return fail(`slot ${slot} en fazla ${champion.capacity} asker alır`);
    }
    // NaN karşılaştırmaları false döndüğü için koşul "içeride mi" diye sorulur.
    const inside =
      typeof x === 'number' &&
      typeof y === 'number' &&
      x >= 0 &&
      x <= arena.width &&
      y >= minY &&
      y <= maxY;
    if (!inside) return fail(`slot ${slot} kendi yarı alanının dışında`);

    placedBySlot.set(slot, placed);
    value.push({ slot, x, y, count });
  }
  return { ok: true, value };
}

export interface VillageContext {
  /** Kayıttaki savunmaların seviyesi, yapı id'sine göre (sunucu kayıttan verir). */
  ownedLevels: Readonly<Record<string, Level>>;
}

interface Rect {
  id: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Pozitif alanlı kesişme; kenar teması çakışma değildir. */
const overlaps = (a: Rect, b: Rect): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Köy: sabit binalar balance.village.buildings ile aynı yerde, savunmalar köy alanı içinde, giriş
 * şeridi dışında, hiçbir yapıyla çakışmıyor, tür başına sayı village.maxDefenses'ı ve seviye
 * kayıttaki seviyeyi aşmıyor. Boyutlar balance'tan (konum = dikdörtgenin merkezi).
 */
export function validateVillage(
  village: unknown,
  { ownedLevels }: VillageContext,
  balance: Balance,
): ValidationResult<VillageLayout> {
  const config = balance.village;
  if (typeof village !== 'object' || village === null) return fail('köy bekleniyor');
  const { structures } = village as Partial<Record<keyof VillageLayout, unknown>>;
  if (!Array.isArray(structures)) return fail('yapı listesi bekleniyor');

  const fixed = new Map(config.buildings.map((b) => [b.id, b]));
  const seenIds = new Set<string>();
  const defenseCounts = new Map<string, number>();
  const rects: Rect[] = [];
  const value: VillageStructure[] = [];

  for (const item of structures as unknown[]) {
    if (typeof item !== 'object' || item === null) return fail('geçersiz yapı');
    const { id, type, x, y, level } = item as Partial<Record<keyof VillageStructure, unknown>>;
    if (typeof id !== 'string' || id === '') return fail('geçersiz yapı id');
    if (seenIds.has(id)) return fail(`yinelenen yapı id: ${id}`);
    seenIds.add(id);
    if (typeof type !== 'string') return fail(`geçersiz yapı türü: ${id}`);
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x + y)) {
      return fail(`geçersiz konum: ${id}`);
    }

    const building = Object.hasOwn(balance.buildings, type) ? balance.buildings[type] : undefined;
    const defense = Object.hasOwn(balance.defenses, type) ? balance.defenses[type] : undefined;
    const stats = building ?? defense;
    if (!stats) return fail(`bilinmeyen yapı türü: ${type}`);

    if (building) {
      const expected = fixed.get(id);
      if (!expected || expected.type !== type || expected.x !== x || expected.y !== y) {
        return fail(`sabit bina yerinden oynatılamaz: ${id}`);
      }
      value.push({ id, type, x, y });
    } else {
      const count = (defenseCounts.get(type) ?? 0) + 1;
      const max = config.maxDefenses[type] ?? 0;
      if (count > max) return fail(`${type} en fazla ${max} tane`);
      defenseCounts.set(type, count);

      const lvl = level ?? 1;
      if (typeof lvl !== 'number' || !Number.isInteger(lvl) || lvl < 1) {
        return fail(`geçersiz seviye: ${id}`);
      }
      const owned = Object.hasOwn(ownedLevels, id) ? ownedLevels[id] : undefined;
      if (owned === undefined) return fail(`sahip olunmayan savunma: ${id}`);
      if (lvl > owned) return fail(`${id} seviyesi en fazla ${owned}`);
      value.push({ id, type, x, y, level: lvl });
    }

    const rect: Rect = {
      id,
      left: x - stats.size.w / 2,
      right: x + stats.size.w / 2,
      top: y - stats.size.h / 2,
      bottom: y + stats.size.h / 2,
    };
    const inside =
      rect.left >= 0 && rect.right <= config.width && rect.top >= 0 && rect.bottom <= config.height;
    if (!inside) return fail(`köy alanı dışında: ${id}`);
    if (rect.left < config.entryLane.maxX && rect.right > config.entryLane.minX) {
      return fail(`giriş şeridine yapı konamaz: ${id}`);
    }
    const hit = rects.find((other) => overlaps(other, rect));
    if (hit) return fail(`yapılar çakışıyor: ${hit.id}, ${id}`);
    rects.push(rect);
  }

  const missing = config.buildings.find((b) => !seenIds.has(b.id));
  if (missing) return fail(`sabit bina eksik: ${missing.id}`);
  return { ok: true, value: { width: config.width, height: config.height, structures: value } };
}
