import {
  applyLevel,
  secondsToTicks,
  TICK_MS,
  type Balance,
  type ChampionId,
  type Command,
  type RaidEndReason,
  type RaidEngine,
  type RaidInput,
  type RaidOrderTarget,
  type RaidResult,
  type SimEvent,
  type SimFrame,
  type SlotIndex,
  type Tick,
  type UnitState,
  type UnitStats,
} from '@microwars/shared';
import { championStats } from '../battle/units.js';
import { gridPositions, separate, type SnapshotPoint } from '../spatial.js';
import {
  createStructures,
  distanceSqToStructure,
  isResource,
  lootOf,
  nearestPoint,
  type RaidStructure,
} from './structures.js';

const TICK_SECONDS = TICK_MS / 1000;
/** Kayan nokta toleransı (oyun değeri değil): menzil sınırı ve eşit mesafe karşılaştırmaları. */
const EPSILON = 1e-9;

interface RaidUnit {
  id: number;
  slot: SlotIndex;
  championId: ChampionId;
  /** Seviye uygulanmış istatistikler; azami can stats.hp. */
  stats: UnitStats;
  x: number;
  y: number;
  hp: number;
  state: UnitState;
  cooldown: number;
  /** Sahaya bırakıldı mı; bırakılmayan birim frame'de yer almaz, savaşa katılmaz. */
  dropped: boolean;
  /** Sancak emri; tamamlanınca (yapı yıkıldı / konuma varıldı) null, otomatik hedefleme sürer. */
  order: UnitOrder | null;
}

type UnitOrder =
  | { kind: 'structure'; structure: RaidStructure }
  /** Birimin kendi varış noktası: emir noktası + emir anında grup merkezine göre konumu. */
  | { kind: 'position'; x: number; y: number };

/** Savunma atışı. impactDelay 0 ise atış tick'inde, değilse impactTick'te sonuçlanır. */
interface Strike {
  impactTick: Tick;
  sourceId: string;
  /** Atış anında hedefin konumu; alan hasarının merkezi. */
  x: number;
  y: number;
  targetId: number;
  damage: number;
  splashRadius: number;
}

interface UnitHit {
  sourceId: string;
  target: RaidUnit;
  amount: number;
}

interface StructureHit {
  sourceId: number;
  target: RaidStructure;
  amount: number;
}

interface Outcome {
  reason: RaidEndReason;
  endTick: Tick;
}

interface RaidState {
  input: RaidInput;
  /** id sırasına göre (slot sırası, slot içinde birim sırası). */
  units: RaidUnit[];
  /** Köy sırasına göre. */
  structures: RaidStructure[];
  tick: Tick;
  strikes: Strike[];
  droppedSlots: Set<SlotIndex>;
  /** Kullanılan sancak hakkı (geçerli emirler). */
  ordersUsed: number;
  destroyedIds: string[];
  outcome: Outcome | null;
}

/** Baskın motoru. İstemci yerel çalıştırır, sunucu aynı girdi + komutlarla doğrular. */
export function createRaidEngine(balance: Balance): RaidEngine {
  const radius = balance.battle.unitRadius;
  const lane = balance.village.entryLane;
  const maxTicks = secondsToTicks(balance.timings.raidMaxSeconds);
  let state: RaidState | null = null;

  function current(): RaidState {
    if (!state) throw new Error('motor başlatılmadı: önce init çağrılmalı');
    return state;
  }

  /** Kadro TransitionResult'tan gelir: birimler mevcut canlarıyla, istatistikler applyLevel ile. */
  function createUnits(input: RaidInput): RaidUnit[] {
    const units: RaidUnit[] = [];
    for (const slot of input.attacker.slots) {
      const stats = applyLevel(championStats(balance, slot.championId), slot.level, balance);
      for (const health of slot.units) {
        units.push({
          id: units.length + 1,
          slot: slot.slot,
          championId: slot.championId,
          stats,
          x: 0,
          y: 0,
          hp: health.hp,
          state: 'idle',
          cooldown: 0,
          dropped: false,
          order: null,
        });
      }
    }
    return units;
  }

  /**
   * Bırakma: her slot bir kez, tek grup halinde, giriş şeridinde (x minX..maxX) ve köy içinde.
   * Geçersiz komut (bilinmeyen/boş slot, ikinci bırakma, şerit dışı nokta) yok sayılır.
   */
  function handleDrops(s: RaidState, commands: readonly Command[]) {
    const drops = commands.filter((c) => c.type === 'raidDrop').sort((a, b) => a.slot - b.slot);
    for (const c of drops) {
      if (s.droppedSlots.has(c.slot)) continue;
      if (c.x < lane.minX || c.x > lane.maxX || c.y < 0 || c.y > s.input.village.height) continue;
      const group = s.units.filter((u) => u.slot === c.slot);
      if (group.length === 0) continue;
      s.droppedSlots.add(c.slot);
      const positions = gridPositions(c, group.length, radius * 2, 1);
      group.forEach((u, i) => {
        u.x = positions[i]!.x;
        u.y = positions[i]!.y;
        u.dropped = true;
      });
      clampToVillage(s, group);
    }
  }

  /**
   * Sancak: sahada canlı birimi olan slota yıkılmamış yapı veya köy içi konum emri. Toplam
   * raid.bannerOrders hak; geçersiz emir yok sayılır ve hak tüketmez. Yeni emir eskisinin yerine geçer.
   */
  function handleOrders(s: RaidState, commands: readonly Command[]) {
    const orders = commands.filter((c) => c.type === 'raidOrder').sort((a, b) => a.slot - b.slot);
    for (const c of orders) {
      if (s.ordersUsed >= balance.raid.bannerOrders) return;
      const group = s.units.filter((u) => u.slot === c.slot && u.dropped && u.state !== 'dead');
      if (group.length === 0) continue;
      const order = orderFor(s, c.target, group);
      if (!order) continue;
      s.ordersUsed += 1;
      group.forEach((u, i) => (u.order = order[i]!));
    }
  }

  /** Emri gruptaki her birim için kurar; geçersizse null. */
  function orderFor(
    s: RaidState,
    target: RaidOrderTarget,
    group: readonly RaidUnit[],
  ): UnitOrder[] | null {
    if (target.kind === 'structure') {
      const structure = s.structures.find((st) => st.id === target.structureId);
      if (!structure || structure.destroyed) return null;
      return group.map(() => ({ kind: 'structure', structure }));
    }
    const { width, height } = s.input.village;
    if (target.x < 0 || target.x > width || target.y < 0 || target.y > height) return null;
    // Grup dizilişini korur: her birim emir noktasına, grup merkezine göre konumu kadar kaymış yere gider.
    let cx = 0;
    let cy = 0;
    for (const u of group) {
      cx += u.x / group.length;
      cy += u.y / group.length;
    }
    return group.map((u) => ({
      kind: 'position',
      x: Math.min(width - radius, Math.max(radius, target.x + u.x - cx)),
      y: Math.min(height - radius, Math.max(radius, target.y + u.y - cy)),
    }));
  }

  /** Birim ile yapı kenarı arasındaki boşluk (iç içe ise 0). */
  function gapTo(structure: RaidStructure, p: SnapshotPoint): number {
    return Math.max(0, Math.sqrt(distanceSqToStructure(structure, p)) - radius);
  }

  /** Savunmanın menzil bandındaki (minRange..range) en yakın canlı birim; eşitlikte küçük id. */
  function defenseTarget(
    s: RaidState,
    snap: readonly SnapshotPoint[],
    structure: RaidStructure,
  ): number {
    const attack = structure.attack!;
    let best = -1;
    let bestDist = 0;
    s.units.forEach((_, i) => {
      const p = snap[i]!;
      if (!p.alive) return;
      const gap = gapTo(structure, p);
      if (gap < attack.minRange - EPSILON || gap > attack.range + EPSILON) return;
      if (best === -1 || gap < bestDist - EPSILON) {
        best = i;
        bestDist = gap;
      }
    });
    return best;
  }

  /** Atışın vurduğu birimler: alan hasarında merkezin çevresi, değilse yalnız hedef. */
  function strikeHits(s: RaidState, snap: readonly SnapshotPoint[], strike: Strike): UnitHit[] {
    const victims = s.units.filter((u, i) => {
      const p = snap[i]!;
      if (!p.alive) return false;
      if (strike.splashRadius <= 0) return u.id === strike.targetId;
      const dx = p.x - strike.x;
      const dy = p.y - strike.y;
      return dx * dx + dy * dy <= strike.splashRadius * strike.splashRadius;
    });
    return victims.map((target) => ({ sourceId: strike.sourceId, target, amount: strike.damage }));
  }

  /** Savunmalar: bekleyen mermiler düşer, sonra her savunma hedef seçip atış yapar. */
  function decideDefenses(s: RaidState, snap: readonly SnapshotPoint[], hits: UnitHit[]) {
    for (const strike of s.strikes.filter((st) => st.impactTick === s.tick)) {
      hits.push(...strikeHits(s, snap, strike));
    }
    s.strikes = s.strikes.filter((st) => st.impactTick > s.tick);

    for (const structure of s.structures) {
      const attack = structure.attack;
      if (structure.destroyed || !attack) continue;
      if (structure.cooldown > 0) structure.cooldown -= 1;
      if (structure.cooldown > 0) continue;
      const targetIndex = defenseTarget(s, snap, structure);
      if (targetIndex === -1) continue;
      const target = snap[targetIndex]!;
      const strike: Strike = {
        impactTick: s.tick + (attack.impactDelay > 0 ? secondsToTicks(attack.impactDelay) : 0),
        sourceId: structure.id,
        x: target.x,
        y: target.y,
        targetId: s.units[targetIndex]!.id,
        damage: attack.damage,
        splashRadius: attack.splashRadius,
      };
      if (strike.impactTick === s.tick) hits.push(...strikeHits(s, snap, strike));
      else s.strikes.push(strike);
      structure.cooldown = secondsToTicks(attack.interval);
    }
  }

  /** En yakın yıkılmamış (ve accept'e uyan) yapı (dikdörtgene mesafe); eşitlikte küçük id. */
  function nearestStructure(
    s: RaidState,
    p: SnapshotPoint,
    accept: (structure: RaidStructure) => boolean = () => true,
  ): RaidStructure | null {
    let best: RaidStructure | null = null;
    let bestDist = 0;
    for (const structure of s.structures) {
      if (structure.destroyed || !accept(structure)) continue;
      const dist = distanceSqToStructure(structure, p);
      if (
        !best ||
        dist < bestDist - EPSILON ||
        (dist <= bestDist + EPSILON && structure.id < best.id)
      ) {
        best = structure;
        bestDist = dist;
      }
    }
    return best;
  }

  /**
   * Trait öncelikleri: prioritizeDefenses saldıran savunmaları (attack alanı olan; barikat değil),
   * resourceDamage / resourceApproachSpeed kaynak tesislerini önceler. Öncelikli yapı kalmadıysa
   * en yakın yapı. Öncelik trait'i yoksa null.
   */
  function preference(stats: UnitStats): ((structure: RaidStructure) => boolean) | null {
    const defenses = stats.traits.some((t) => t.kind === 'prioritizeDefenses');
    const resources = stats.traits.some(
      (t) => t.kind === 'resourceDamage' || t.kind === 'resourceApproachSpeed',
    );
    if (!defenses && !resources) return null;
    return (st) => (defenses && st.attack !== undefined) || (resources && isResource(st));
  }

  function autoTarget(s: RaidState, unit: RaidUnit, p: SnapshotPoint): RaidStructure | null {
    const prefers = preference(unit.stats);
    return (prefers && nearestStructure(s, p, prefers)) ?? nearestStructure(s, p);
  }

  /** Yapıya hasar: buildingDamageMultiplier tüm yapılara, resourceDamage kaynak tesislerine. */
  function damageTo(stats: UnitStats, structure: RaidStructure): number {
    let damage = stats.damage * stats.buildingDamageMultiplier;
    for (const t of stats.traits) {
      if (t.kind === 'resourceDamage' && isResource(structure)) damage *= t.multiplier;
    }
    return damage;
  }

  /** Hız: resourceApproachSpeed kaynak tesisine yürürken hızı artırır. */
  function speedToward(stats: UnitStats, structure: RaidStructure | null): number {
    let bonus = 0;
    for (const t of stats.traits) {
      if (t.kind === 'resourceApproachSpeed' && structure && isResource(structure)) {
        bonus += t.speedBonus;
      }
    }
    return stats.speed * (1 + bonus);
  }

  /** Sancak emri sürüyorsa döner; yıkılan yapı veya varılan konum emri bitirir. */
  function activeOrder(unit: RaidUnit, self: SnapshotPoint): UnitOrder | null {
    const order = unit.order;
    if (!order) return null;
    const done =
      order.kind === 'structure'
        ? order.structure.destroyed
        : (order.x - self.x) * (order.x - self.x) + (order.y - self.y) * (order.y - self.y) <=
          radius * radius;
    if (done) unit.order = null;
    return unit.order;
  }

  function walk(
    unit: RaidUnit,
    self: SnapshotPoint,
    target: { x: number; y: number; maxMove: number; speed: number },
  ) {
    const { x, y, maxMove, speed } = target;
    const dx = x - self.x;
    const dy = y - self.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist === 0) return;
    const move = Math.min(speed * TICK_SECONDS, maxMove);
    unit.x = self.x + (dx / dist) * move;
    unit.y = self.y + (dy / dist) * move;
  }

  /**
   * Birimler: sancak emri varsa ona uyar (trait önceliklerinin de önüne geçer; konum emrinde yolda
   * saldırmaz), yoksa otomatik hedefe yürür, menzildeyse saldırır. Yapılar hareketi engellemez.
   */
  function decideUnits(s: RaidState, snap: readonly SnapshotPoint[], hits: StructureHit[]) {
    s.units.forEach((unit, i) => {
      const self = snap[i]!;
      if (!self.alive) return;
      if (unit.cooldown > 0) unit.cooldown -= 1;
      const order = activeOrder(unit, self);
      if (order?.kind === 'position') {
        unit.state = 'moving';
        const dx = order.x - self.x;
        const dy = order.y - self.y;
        const maxMove = Math.sqrt(dx * dx + dy * dy);
        walk(unit, self, { x: order.x, y: order.y, maxMove, speed: speedToward(unit.stats, null) });
        return;
      }
      const target = order?.kind === 'structure' ? order.structure : autoTarget(s, unit, self);
      if (!target) {
        unit.state = 'idle';
        return;
      }
      const gap = gapTo(target, self);
      if (gap <= unit.stats.range + EPSILON) {
        unit.state = 'attacking';
        if (unit.cooldown <= 0) {
          hits.push({ sourceId: unit.id, target, amount: damageTo(unit.stats, target) });
          unit.cooldown = secondsToTicks(unit.stats.attackInterval);
        }
        return;
      }
      unit.state = 'moving';
      const q = nearestPoint(target, self);
      const speed = speedToward(unit.stats, target);
      walk(unit, self, { x: q.x, y: q.y, maxMove: gap - unit.stats.range, speed });
    });
  }

  function clampToVillage(s: RaidState, units: readonly RaidUnit[]) {
    const { width, height } = s.input.village;
    for (const u of units) {
      u.x = Math.min(width - radius, Math.max(radius, u.x));
      u.y = Math.min(height - radius, Math.max(radius, u.y));
    }
  }

  /** Tüm hasarlar birlikte uygulanır; hasar hedefin kalan canıyla sınırlıdır. */
  function applyHits(
    s: RaidState,
    unitHits: readonly UnitHit[],
    structureHits: readonly StructureHit[],
    events: SimEvent[],
  ) {
    for (const h of unitHits) {
      const amount = Math.min(h.amount, h.target.hp);
      if (amount <= 0) continue;
      h.target.hp -= amount;
      events.push({
        type: 'damage',
        tick: s.tick,
        sourceId: h.sourceId,
        targetId: h.target.id,
        amount,
      });
    }
    for (const h of structureHits) {
      const amount = Math.min(h.amount, h.target.hp);
      if (amount <= 0) continue;
      h.target.hp -= amount;
      // Toplama yerine kalan candan: tam yıkımda hasar tam olarak azami can olsun (kayan nokta birikmesin).
      h.target.damageTaken = h.target.maxHp - h.target.hp;
      events.push({
        type: 'damage',
        tick: s.tick,
        sourceId: h.sourceId,
        targetId: h.target.id,
        amount,
      });
    }
  }

  /** Kaynak tesisindeki ganimet artışı tesis başına loot olayıyla bildirilir (köy sırasıyla). */
  function reportLoot(s: RaidState, events: SimEvent[]) {
    for (const st of s.structures) {
      const loot = lootOf(st);
      if (loot <= st.looted || st.building?.role !== 'resource') continue;
      const gain = loot - st.looted;
      st.looted = loot;
      const amount = { gold: 0, wood: 0 };
      amount[st.building.resource] = gain;
      events.push({ type: 'loot', tick: s.tick, structureId: st.id, amount });
    }
  }

  /** Ölümler ve yıkımlar en sonda, id / köy sırasıyla. */
  function resolveLosses(s: RaidState, events: SimEvent[]) {
    for (const u of s.units) {
      if (!u.dropped || u.state === 'dead' || u.hp > 0) continue;
      u.hp = 0;
      u.state = 'dead';
      events.push({ type: 'death', tick: s.tick, unitId: u.id });
    }
    for (const st of s.structures) {
      if (st.destroyed || st.hp > 0) continue;
      st.hp = 0;
      st.destroyed = true;
      s.destroyedIds.push(st.id);
      events.push({
        type: 'buildingDestroyed',
        tick: s.tick,
        structureId: st.id,
        structureType: st.type,
      });
    }
  }

  /** Belediye düşmesi baskını bitirmez. Aynı tick'te birden çok neden varsa sıra: yıkım, ölüm, süre. */
  function checkOutcome(s: RaidState): Outcome | null {
    if (s.structures.every((st) => st.destroyed)) {
      return { reason: 'allDestroyed', endTick: s.tick };
    }
    if (s.units.every((u) => u.state === 'dead')) {
      return { reason: 'attackersDead', endTick: s.tick };
    }
    if (s.tick >= maxTicks) return { reason: 'timeout', endTick: s.tick };
    return null;
  }

  function frame(s: RaidState, events: SimEvent[]): SimFrame {
    return {
      tick: s.tick,
      units: s.units
        .filter((u) => u.dropped)
        .map((u) => ({
          id: u.id,
          team: s.input.attacker.team,
          slot: u.slot,
          championId: u.championId,
          x: u.x,
          y: u.y,
          hp: u.hp,
          maxHp: u.stats.hp,
          state: u.state,
        })),
      structures: s.structures.map((st) => ({
        id: st.id,
        type: st.type,
        x: st.x,
        y: st.y,
        hp: st.hp,
        maxHp: st.maxHp,
        destroyed: st.destroyed,
      })),
      events,
    };
  }

  return {
    init(input) {
      state = {
        input,
        units: createUnits(input),
        structures: createStructures(input.village, balance),
        tick: 0,
        strikes: [],
        droppedSlots: new Set(),
        ordersUsed: 0,
        destroyedIds: [],
        outcome: null,
      };
    },

    // Geri çekilme: o tick'te baskın biter (o tick simüle edilmez), o ana kadarki sonuç korunur.
    // Eşzamanlı tick (meydandaki gibi): komutlar → tick başı görüntüsü → savunma ve birim kararları
    // → ayrışma → tüm hasarlar birlikte → ölüm/yıkım en sonda → bitiş.
    step(commands) {
      const s = current();
      if (s.outcome) throw new Error('baskın bitti: step çağrılamaz');
      s.tick += 1;
      const events: SimEvent[] = [];
      if (commands.some((c) => c.type === 'raidRetreat')) {
        s.outcome = { reason: 'retreat', endTick: s.tick };
        return frame(s, events);
      }
      handleDrops(s, commands);
      handleOrders(s, commands);

      const snap: SnapshotPoint[] = s.units.map((u) => ({
        x: u.x,
        y: u.y,
        alive: u.dropped && u.state !== 'dead',
      }));
      const unitHits: UnitHit[] = [];
      const structureHits: StructureHit[] = [];
      decideDefenses(s, snap, unitHits);
      decideUnits(s, snap, structureHits);
      separate(s.units, snap, radius);
      clampToVillage(
        s,
        s.units.filter((u) => u.dropped && u.state !== 'dead'),
      );

      applyHits(s, unitHits, structureHits, events);
      reportLoot(s, events);
      resolveLosses(s, events);
      s.outcome = checkOutcome(s);
      return frame(s, events);
    },

    isFinished() {
      return current().outcome !== null;
    },

    result(): RaidResult {
      const s = current();
      if (!s.outcome) throw new Error('baskın bitmedi: önce isFinished() true olmalı');
      const structureDamage: Record<string, number> = {};
      const loot = { gold: 0, wood: 0 };
      for (const st of s.structures) {
        structureDamage[st.id] = st.damageTaken;
        if (st.building?.role === 'resource') loot[st.building.resource] += st.looted;
      }
      return {
        ...s.outcome,
        structureDamage,
        destroyedStructureIds: [...s.destroyedIds],
        townHallDestroyed: s.structures.some(
          (st) => st.destroyed && st.building?.role === 'townHall',
        ),
        loot,
      };
    },
  };
}
