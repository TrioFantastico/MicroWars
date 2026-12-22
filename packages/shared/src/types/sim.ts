import type { Resources } from '../balance/schema.js';

// Simülasyon sözleşmesi. Koordinatlar 2D mantıksal birimdir (arena 24x40 dikey, köy 30x20; ölçüler balance.json'da).
// Orijin sol üst: x sağa, y aşağı doğru artar.
// Takım 0 alt yarı, takım 1 üst yarı. İzometrik çizim yalnızca istemcinin işidir.

/** balance.json'daki şampiyon anahtarı (ör. "barbar"). Yeni şampiyon = yeni anahtar, kod değişmez. */
export type ChampionId = string;
/** balance.json'daki savunma veya bina anahtarı (ör. "okcu_kulesi", "belediye"). */
export type StructureTypeId = string;
export type AbilityId = string;

/** 0 = odayı açan oyuncu (alt yarı), 1 = katılan oyuncu (üst yarı). */
export type Team = 0 | 1;
/** Kadro slotu, 0..slotCount-1. */
export type SlotIndex = number;
/** Sabit adım sayacı; 1 tick = 50 ms. */
export type Tick = number;

export interface Vec2 {
  x: number;
  y: number;
}

/** Bir slotun bir grubunun yerleşimi. Slot birden çok gruba bölünebilir. */
export interface Placement {
  slot: SlotIndex;
  x: number;
  y: number;
  /** Bu gruptaki asker sayısı. Yerleşmeyen askerler varsayılan sıraya konur. */
  count: number;
}

/** Uzunluğu slotCount olan kadro; aynı şampiyon en fazla maxSameChampion kez. */
export type Squad = readonly ChampionId[];

/** Yükseltme seviyesi, 1..balance.upgrades.maxLevel. Alan yoksa 1 sayılır. */
export type Level = number;

/** Maç girdisindeki kadro slotu. Seviye istemciden değil, sunucunun kaydından gelir. */
export interface SquadSlot {
  championId: ChampionId;
  /** Yoksa 1. Şampiyonlar yükseltilmez; sunucu şimdilik hep 1 doldurur (ileride çağ kademesi). */
  level?: Level;
}

export interface PlayerSetup {
  /** Slot sırasına göre; uzunluğu slotCount. */
  squad: readonly SquadSlot[];
  placements: readonly Placement[];
}

/** Meydan savaşının tüm girdisi. Aynı girdi + aynı komutlar = aynı sonuç. */
export interface MatchInput {
  seed: number;
  arenaId: string;
  players: readonly [PlayerSetup, PlayerSetup];
}

/** Simülasyona giren oyuncu komutları; hepsi uygulanacakları tick ile işaretlidir. */
export type Command =
  | { type: 'ability'; tick: Tick; team: Team; abilityId: AbilityId; x: number; y: number }
  | { type: 'raidDrop'; tick: Tick; slot: SlotIndex; x: number; y: number }
  | { type: 'raidOrder'; tick: Tick; slot: SlotIndex; target: RaidOrderTarget }
  | { type: 'raidRetreat'; tick: Tick };

export type RaidOrderTarget =
  { kind: 'position'; x: number; y: number } | { kind: 'structure'; structureId: string };

export type UnitState = 'idle' | 'moving' | 'attacking' | 'dead';

export interface FrameUnit {
  /** Maç içinde benzersiz, artan sırada. İşleme sırası id sırasıdır. */
  id: number;
  team: Team;
  slot: SlotIndex;
  championId: ChampionId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  state: UnitState;
}

export interface FrameStructure {
  id: string;
  type: StructureTypeId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

export type SimEvent =
  | {
      type: 'damage';
      tick: Tick;
      sourceId: number | string;
      targetId: number | string;
      amount: number;
    }
  | { type: 'death'; tick: Tick; unitId: number }
  | { type: 'meteor'; tick: Tick; phase: 'cast' | 'impact'; team: Team; x: number; y: number }
  | { type: 'buildingDestroyed'; tick: Tick; structureId: string; structureType: StructureTypeId }
  | { type: 'loot'; tick: Tick; structureId: string; amount: Resources }
  | {
      /** Karakter özelliği; tüm özellikler bu tek olayı kullanır. */
      type: 'skill';
      tick: Tick;
      /** Özelliği kullanan birim. */
      unitId: number;
      /** Özelliğin adı; istemci efekti buna göre seçer. */
      skill: string;
      /** start: özellik başladı (anlık özellikte tek olay). end: süren özellik bitti. */
      phase: 'start' | 'end';
      /** Etkilenen birimlerin id'leri. */
      targetIds?: number[];
      /** Özelliğin arenadaki noktası. */
      x?: number;
      y?: number;
      /** Süren özelliğin biteceği tick. */
      endTick?: Tick;
      /** Özelliğe özgü sayı (ör. kalkan miktarı). */
      value?: number;
    };

/** Bir tick sonundaki görüntü. events yalnızca bu tick'te olanlardır. */
export interface SimFrame {
  tick: Tick;
  units: FrameUnit[];
  /** Yalnızca baskında dolu. */
  structures: FrameStructure[];
  events: SimEvent[];
}

export interface UnitHealth {
  hp: number;
  maxHp: number;
}

export interface SlotSurvivors {
  slot: SlotIndex;
  championId: ChampionId;
  /** MatchInput'taki seviye (baskında hasar hesabı için taşınır). */
  level: Level;
  startCount: number;
  /** Ölenler. */
  dead: number;
  survivors: UnitHealth[];
}

/**
 * elimination: rakip tükendi. timeoutHpRatio: süre doldu, can oranı yüksek olan kazandı.
 * firstDamage: oranlar eşit, ilk hasarı tek takım verdi. tiebreak: ilk hasar da belirleyici değil
 * (hiç hasar yok ya da iki takım aynı tick'te vurdu), kazanan maç tohumuyla seçildi.
 */
export type BattleEndReason = 'elimination' | 'timeoutHpRatio' | 'firstDamage' | 'tiebreak';

export interface BattleResult {
  winner: Team;
  reason: BattleEndReason;
  endTick: Tick;
  /** Takım sırasına göre (0, 1), her biri slot sırasına göre. */
  slots: readonly [SlotSurvivors[], SlotSurvivors[]];
}

/** Geçiş yalnızca kazanana uygulanır; sonuç baskın kadrosudur. */
export interface TransitionResult {
  team: Team;
  slots: {
    slot: SlotIndex;
    championId: ChampionId;
    level: Level;
    /** İyileşen sağ kalanlar + geri dönenler. */
    units: UnitHealth[];
    revived: number;
  }[];
}

export interface VillageStructure {
  id: string;
  type: StructureTypeId;
  x: number;
  y: number;
  /** Yalnızca savunmalar için anlamlı; sabit binaların seviyesi yoktur. Yoksa 1. */
  level?: Level;
}

/** Savunmacının kayıtlı köyü. Giriş şeridi solda. */
export interface VillageLayout {
  width: number;
  height: number;
  structures: VillageStructure[];
}

export interface RaidInput {
  seed: number;
  attacker: TransitionResult;
  village: VillageLayout;
}

export type RaidEndReason = 'attackersDead' | 'retreat' | 'timeout' | 'allDestroyed';

/**
 * Ham baskın sonucu. Ekonomi (gerçek transfer, %5 sınırı, fetih bonusu)
 * sunucuda balance.economy ile hesaplanır; sim savunmacının kasasını bilmez.
 */
export interface RaidResult {
  endTick: Tick;
  reason: RaidEndReason;
  /** Yapı id -> verilen toplam hasar. */
  structureDamage: Record<string, number>;
  destroyedStructureIds: string[];
  townHallDestroyed: boolean;
  /** Tesis hasarıyla orantılı toplam ganimet. */
  loot: Resources;
}
