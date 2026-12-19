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
  traits: z.array(TraitSchema).default([]),
});
export type UnitStats = z.infer<typeof ChampionStatsSchema>;

export const DefenseAttackSchema = z.strictObject({
  damage: positive,
  interval: positive,
  minRange: nonNegative,
  range: positive,
  splashRadius: nonNegative,
  /** Atış ile isabet arası saniye. */
  impactDelay: nonNegative,
});

export const DefenseStatsSchema = z.strictObject({
  hp: positive,
  attack: DefenseAttackSchema.optional(),
  blocksMovement: z.boolean().default(false),
});
export type DefenseStats = z.infer<typeof DefenseStatsSchema>;

export const BuildingStatsSchema = z.strictObject({
  hp: positive,
  role: z.enum(['townHall', 'resource']),
  resource: z.enum(['gold', 'wood']).optional(),
});
export type BuildingStats = z.infer<typeof BuildingStatsSchema>;

export const AbilityStatsSchema = z.strictObject({
  /** Saniye. */
  delay: nonNegative,
  radius: positive,
  damage: positive,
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
    arenas: z.record(z.string(), ArenaSchema),
    champions: z.record(z.string(), ChampionStatsSchema),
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
    economy: z.strictObject({
      battleWin: ResourcesSchema,
      battleLoss: ResourcesSchema,
      /** Tesis tamamen yıkıldığında verilen ganimet; kısmi hasarda orantılı. */
      raidLootAtFullDestruction: z.record(z.string(), ResourcesSchema),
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
    for (const id of Object.keys(balance.economy.raidLootAtFullDestruction)) {
      if (balance.buildings[id]?.role !== 'resource') {
        ctx.addIssue({
          code: 'custom',
          path: ['economy', 'raidLootAtFullDestruction', id],
          message: 'yalnızca kaynak tesisi ganimet verir',
        });
      }
    }
  });

export type Balance = z.infer<typeof BalanceSchema>;
