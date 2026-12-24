import { z } from 'zod';

/** Kodda karşılığı olan davranışlar. Yeni davranış = sim'de yeni kod. */
export const BEHAVIORS = ['melee', 'ranged', 'tank', 'raider', 'aoe'] as const;
export const BehaviorSchema = z.enum(BEHAVIORS);
export type Behavior = z.infer<typeof BehaviorSchema>;

const positive = z.number().positive();
const nonNegative = z.number().nonnegative();
const ratio = z.number().min(0).max(1);

export const ResourcesSchema = z.strictObject({
  gold: z.number().int().nonnegative(),
  wood: z.number().int().nonnegative(),
});
export type Resources = z.infer<typeof ResourcesSchema>;

/** Şampiyon pasifleri. Yeni tür = sim'de yeni kod; değerler buradan okunur. */
export const TraitSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('lowHpAttackSpeed'),
    hpBelowRatio: ratio,
    attackSpeedBonus: nonNegative,
  }),
  z.strictObject({ kind: z.literal('prioritizeDefenses') }),
  z.strictObject({ kind: z.literal('resourceDamage'), multiplier: positive }),
  z.strictObject({ kind: z.literal('resourceApproachSpeed'), speedBonus: nonNegative }),
  /** Meydan: `radius` içindeki dostlarından birine en yakın düşmana saldırır. */
  z.strictObject({ kind: z.literal('guardAllies'), radius: positive }),
]);
export type Trait = z.infer<typeof TraitSchema>;

export const ChampionStatsSchema = z.strictObject({
  era: z.string().min(1),
  behavior: BehaviorSchema,
  /** Bir slottaki asker sayısı. */
  capacity: z.number().int().positive(),
  hp: positive,
  damage: nonNegative,
  /** Saniye. */
  attackInterval: positive,
  /** Mantıksal birim. */
  range: positive,
  /** Birim/saniye. */
  speed: positive,
  buildingDamageMultiplier: positive.default(1),
  /** Yalnızca aoe davranışı için. */
  splashRadius: positive.optional(),
  /** Yalnızca aoe: alandaki yan hedeflerin aldığı hasar oranı (ana hedef tam hasar). Yoksa 1. */
  splashDamageRatio: ratio.optional(),
  traits: z.array(TraitSchema).default([]),
});
export type UnitStats = z.infer<typeof ChampionStatsSchema>;

export const ChampionSchema = ChampionStatsSchema.extend({
  /** Kilidi açma bedeli (altın). 0 = başta açık. Şampiyonlar altınla yükseltilmez. */
  unlockCost: z.number().int().nonnegative(),
});
export type Champion = z.infer<typeof ChampionSchema>;

export const DefenseAttackSchema = z.strictObject({
  damage: positive,
  interval: positive,
  minRange: nonNegative,
  range: positive,
  splashRadius: nonNegative,
  /** Atış ile isabet arası saniye. */
  impactDelay: nonNegative,
});

/** Köydeki yapının taban dikdörtgeni; yapı konumu dikdörtgenin merkezidir. */
export const StructureSizeSchema = z.strictObject({ w: positive, h: positive });
export type StructureSize = z.infer<typeof StructureSizeSchema>;

export const DefenseStatsSchema = z.strictObject({
  hp: positive,
  size: StructureSizeSchema,
  attack: DefenseAttackSchema.optional(),
});
export type DefenseStats = z.infer<typeof DefenseStatsSchema>;

export const ResourceKindSchema = z.enum(['gold', 'wood']);
export type ResourceKind = z.infer<typeof ResourceKindSchema>;

/** Belediye ganimet vermez; düşünce yalnızca fetih bonusu (economy.conquestBonus) verilir. */
export const BuildingStatsSchema = z.discriminatedUnion('role', [
  z.strictObject({ hp: positive, size: StructureSizeSchema, role: z.literal('townHall') }),
  z.strictObject({
    hp: positive,
    size: StructureSizeSchema,
    role: z.literal('resource'),
    resource: ResourceKindSchema,
    /** Tam yıkımda verilen ganimet; kısmi hasarda (verilen hasar / azami can) oranında. */
    lootAtFullDestruction: z.number().int().positive(),
  }),
]);
export type BuildingStats = z.infer<typeof BuildingStatsSchema>;

export const AbilityStatsSchema = z.strictObject({
  /** Saniye. */
  delay: nonNegative,
  radius: positive,
  damage: positive,
  /** Bir savaşta takım başına kullanım hakkı; fazla komut yok sayılır. */
  charges: z.number().int().positive(),
});
export type AbilityStats = z.infer<typeof AbilityStatsSchema>;

export const ArenaSchema = z.strictObject({
  era: z.string().min(1),
  width: positive,
  height: positive,
  /** Ortadaki tarafsız şeridin derinliği. */
  neutralDepth: nonNegative,
});
export type Arena = z.infer<typeof ArenaSchema>;

export const VillageStructureSchema = z.strictObject({
  id: z.string().min(1),
  /** balance.buildings veya balance.defenses anahtarı. */
  type: z.string().min(1),
  x: nonNegative,
  y: nonNegative,
});

/** Köy alanı. Orijin sol üst; giriş şeridi solda (entryLane.minX..maxX). */
export const VillageConfigSchema = z.strictObject({
  width: positive,
  height: positive,
  entryLane: z.strictObject({ minX: nonNegative, maxX: positive }),
  /** Sabit binalar; taşınamaz. */
  buildings: z.array(VillageStructureSchema),
  /** Yeni köyün savunmaları; oyuncu köy ekranında taşıyabilir. */
  defaultDefenses: z.array(VillageStructureSchema),
  /** Savunma türü -> köyde en fazla kaç tane; her savunma türü için zorunlu. */
  maxDefenses: z.record(z.string(), z.number().int().nonnegative()),
});
export type VillageConfig = z.infer<typeof VillageConfigSchema>;

export const UpgradeTrackSchema = z.strictObject({
  resource: ResourceKindSchema,
  /** Seviye -> o seviyeye çıkma bedeli. Anahtarlar 2..maxLevel. */
  costByLevel: z.record(z.string(), z.number().int().positive()),
});
export type UpgradeTrack = z.infer<typeof UpgradeTrackSchema>;

export const BalanceSchema = z
  .strictObject({
    version: z.number().int().positive(),
    timings: z.strictObject({
      introSeconds: positive,
      placementSeconds: positive,
      battleMaxSeconds: positive,
      transitionSeconds: positive,
      raidMaxSeconds: positive,
    }),
    squad: z.strictObject({
      slotCount: z.number().int().positive(),
      maxSameChampion: z.number().int().positive(),
    }),
    battle: z.strictObject({
      /** Birim çarpışma yarıçapı; ayrışma ve menzil (kenardan kenara) bununla hesaplanır. */
      unitRadius: positive,
    }),
    arenas: z.record(z.string(), ArenaSchema),
    champions: z.record(z.string(), ChampionSchema),
    defenses: z.record(z.string(), DefenseStatsSchema),
    buildings: z.record(z.string(), BuildingStatsSchema),
    abilities: z.record(z.string(), AbilityStatsSchema),
    transition: z.strictObject({
      healMissingHpRatio: ratio,
      reviveDeadRatio: ratio,
      reviveHpRatio: ratio,
    }),
    raid: z.strictObject({
      bannerOrders: z.number().int().nonnegative(),
    }),
    village: VillageConfigSchema,
    upgrades: z.strictObject({
      maxLevel: z.number().int().min(1),
      /** Seviye başına can ve hasar artışı, toplamsal (seviye 3 = +%20). */
      statBonusPerLevel: nonNegative,
      /** Yalnız savunma seviyesi bedelle yükselir; şampiyon seviyesi (SquadSlot.level) ileride çağ kademesi. */
      defense: UpgradeTrackSchema,
    }),
    economy: z.strictObject({
      /** Yeni oyuncunun başlangıç altını. */
      startingGold: z.number().int().nonnegative(),
      battleWin: ResourcesSchema,
      battleLoss: ResourcesSchema,
      /** Baskın ganimetinin savunmacıdan gerçek transfer edilen payı; gerisi sistem üretimi. */
      raidRealTransferRatio: ratio,
      defenderMaxLossRatio: ratio,
      conquestBonus: ResourcesSchema,
    }),
  })
  .superRefine((balance, ctx) => {
    for (const [id, champion] of Object.entries(balance.champions)) {
      if (champion.behavior === 'aoe' && champion.splashRadius === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['champions', id, 'splashRadius'],
          message: 'aoe davranışı splashRadius ister',
        });
      }
    }
    const expected = Array.from({ length: balance.upgrades.maxLevel - 1 }, (_, i) => String(i + 2));
    const actual = Object.keys(balance.upgrades.defense.costByLevel).sort();
    if (actual.join() !== expected.join()) {
      ctx.addIssue({
        code: 'custom',
        path: ['upgrades', 'defense', 'costByLevel'],
        message: `seviye anahtarları ${expected.join(', ')} olmalı`,
      });
    }
    checkVillage(balance, ctx);
  });

export type Balance = z.infer<typeof BalanceSchema>;

function checkVillage(
  balance: Pick<Balance, 'village' | 'buildings' | 'defenses'>,
  ctx: z.RefinementCtx,
): void {
  const { village } = balance;
  const seenIds = new Set<string>();
  const groups = [
    { key: 'buildings', items: village.buildings, known: balance.buildings },
    { key: 'defaultDefenses', items: village.defaultDefenses, known: balance.defenses },
  ] as const;
  for (const { key, items, known } of groups) {
    items.forEach((item, index) => {
      const issue = (message: string) =>
        ctx.addIssue({ code: 'custom', path: ['village', key, index], message });
      if (!(item.type in known)) issue(`bilinmeyen yapı türü: ${item.type}`);
      if (seenIds.has(item.id)) issue(`yinelenen yapı id: ${item.id}`);
      seenIds.add(item.id);
      if (item.x > village.width || item.y > village.height) issue('köy alanı dışında');
      if (item.x <= village.entryLane.maxX) issue('giriş şeridine yapı konamaz');
    });
  }
  const defenseTypes = Object.keys(balance.defenses).sort();
  const limitTypes = Object.keys(village.maxDefenses).sort();
  if (defenseTypes.join() !== limitTypes.join()) {
    ctx.addIssue({
      code: 'custom',
      path: ['village', 'maxDefenses'],
      message: `anahtarlar savunma türleri olmalı: ${defenseTypes.join(', ')}`,
    });
  }
  for (const type of Object.keys(balance.buildings)) {
    if (village.buildings.filter((b) => b.type === type).length !== 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['village', 'buildings'],
        message: `her sabit bina köyde tam bir kez olmalı: ${type}`,
      });
    }
  }
}
