import type { SimEvent, Team, Tick, Trait } from '@microwars/shared';

/**
 * Kayan nokta toleransı (oyun değeri değil). Menzil sınırına tam yürüyen birim ve eşit mesafe
 * karşılaştırmaları, aynalı konumlardaki yuvarlama farkı yüzünden iki takımda farklı sonuç vermesin.
 */
export const EPSILON = 1e-9;

/** Bir birimin tick başındaki görüntüsü. Tüm kararlar bundan okunur. */
export interface UnitView {
  readonly id: number;
  readonly team: Team;
  readonly x: number;
  readonly y: number;
  readonly hp: number;
  readonly alive: boolean;
}

/**
 * Birimin özellik hafızası; her init'te boş başlar. Birimin tüm trait'leri aynı hafızayı paylaşır,
 * bu yüzden adlar özelliğe özgü seçilir.
 */
export interface UnitMemory {
  readonly counters: Map<string, number>;
  /** Ad -> bitiş tick'i (`tick + secondsToTicks(saniye)`). */
  readonly timers: Map<string, Tick>;
}

export function createUnitMemory(): UnitMemory {
  return { counters: new Map(), timers: new Map() };
}

/** Özelliğin yaydığı olay; type, tick ve unitId'yi motor doldurur. */
export type SkillEmission = Omit<Extract<SimEvent, { type: 'skill' }>, 'type' | 'tick' | 'unitId'>;

/** Özelliğin gördüğü her şey: görüntü salt okunur, yalnız kendi hafızası yazılabilir. */
export interface SkillContext<T extends Trait = Trait> {
  readonly tick: Tick;
  /** balance.json'daki trait değerleri. */
  readonly trait: Readonly<T>;
  readonly self: UnitView;
  /** Ölüler dahil tüm birimler, id sırasıyla. */
  readonly units: readonly UnitView[];
  readonly memory: UnitMemory;
  readonly emit: (event: SkillEmission) => void;
}

// Metot yazımı bilerek: tablodan trait.kind ile okunan kanca SkillHooks<Trait>'e atanabilsin.
export interface SkillHooks<T extends Trait = Trait> {
  /** Her tick, birimlerin kararlarından önce, canlı birimler için id sırasıyla çağrılır. */
  onTick?(ctx: SkillContext<T>): void;
  /** Hedef birimin id'si veya null. Geçersizse sıradaki trait'e, sonra en yakın düşmana bakılır. */
  chooseTarget?(ctx: SkillContext<T>): number | null;
}

export type SkillTable = {
  readonly [K in Trait['kind']]?: SkillHooks<Extract<Trait, { kind: K }>>;
};

function distanceSquared(a: UnitView, b: UnitView): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/**
 * Koruma: `radius` içindeki (merkezden merkeze, kendisi hariç) canlı dostlarından birine en yakın
 * canlı düşman; eşitlikte küçük id. Yakında dost yoksa null (motor en yakın düşmana döner).
 */
const guardAllies: SkillHooks<Extract<Trait, { kind: 'guardAllies' }>> = {
  chooseTarget({ self, units, trait }) {
    const reach = trait.radius * trait.radius + EPSILON;
    const allies = units.filter(
      (u) =>
        u.alive && u.team === self.team && u.id !== self.id && distanceSquared(u, self) <= reach,
    );
    if (allies.length === 0) return null;
    let best: number | null = null;
    let bestDist = 0;
    for (const enemy of units) {
      if (!enemy.alive || enemy.team === self.team) continue;
      const dist = Math.min(...allies.map((ally) => distanceSquared(enemy, ally)));
      // units id sırasıyla gelir: eşitlikte ilk bulunan (küçük id) kalır.
      if (best === null || dist < bestDist - EPSILON) {
        best = enemy.id;
        bestDist = dist;
      }
    }
    return best;
  },
};

/** Üretimdeki meydan özellikleri. */
export const TRAIT_SKILLS: SkillTable = { guardAllies };
