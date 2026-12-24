import {
  secondsToTicks,
  TICK_MS,
  type AbilityStats,
  type Arena,
  type Balance,
  type BattleEndReason,
  type BattleEngine,
  type BattleResult,
  type Command,
  type MatchInput,
  type SimEvent,
  type SimFrame,
  type SlotSurvivors,
  type Team,
  type Tick,
  type Trait,
} from '@microwars/shared';
import { createRng } from '../rng.js';
import { separate } from '../spatial.js';
import {
  TRAIT_SKILLS,
  type SkillContext,
  type SkillHooks,
  type SkillTable,
  type UnitView,
} from './skills.js';
import { createUnits, type BattleUnit } from './units.js';

const TICK_SECONDS = TICK_MS / 1000;
/**
 * Kayan nokta toleransı (oyun değeri değil). Menzil sınırına tam yürüyen birim ve eşit mesafe
 * karşılaştırmaları, aynalı konumlardaki yuvarlama farkı yüzünden iki takımda farklı sonuç vermesin.
 */
const EPSILON = 1e-9;

interface PendingAbility {
  impactTick: Tick;
  team: Team;
  ability: AbilityStats;
  x: number;
  y: number;
}

interface Outcome {
  winner: Team;
  reason: BattleEndReason;
  endTick: Tick;
}

interface BattleState {
  input: MatchInput;
  arena: Arena;
  /** id sırasına göre. */
  units: BattleUnit[];
  tick: Tick;
  pending: PendingAbility[];
  /** "takım:yetenek" -> kullanılan hak. */
  abilityUses: Map<string, number>;
  /** "İlk hasar" kuralı için: ilk hasarın verildiği tick ve o tick'te hasar veren takımlar. */
  firstDamage: { tick: Tick; teams: Set<Team> } | null;
  outcome: Outcome | null;
}

/** Karar aşamasında toplanan, tick sonunda hep birlikte uygulanan hasar. */
interface Hit {
  sourceTeam: Team;
  sourceId: number | string;
  target: BattleUnit;
  amount: number;
}

/**
 * Meydan savaşı motoru. Sunucu init -> her tick step -> isFinished -> result akışıyla kullanır.
 * skills: trait türüne bağlı özellikler; yalnız testler üretim tablosu dışında değer verir.
 */
export function createBattleEngine(
  balance: Balance,
  skills: SkillTable = TRAIT_SKILLS,
): BattleEngine {
  const radius = balance.battle.unitRadius;
  const maxTicks = secondsToTicks(balance.timings.battleMaxSeconds);
  let state: BattleState | null = null;

  function current(): BattleState {
    if (!state) throw new Error('motor başlatılmadı: önce init çağrılmalı');
    return state;
  }

  /** Bir noktanın çevresindeki (görüntüde) canlı düşmanlar, id sırasıyla. */
  function enemiesWithin(
    s: BattleState,
    snap: readonly UnitView[],
    team: Team,
    x: number,
    y: number,
    r: number,
  ): BattleUnit[] {
    return s.units.filter((u, i) => {
      const p = snap[i]!;
      if (!p.alive || u.team === team) return false;
      const dx = p.x - x;
      const dy = p.y - y;
      return dx * dx + dy * dy <= r * r;
    });
  }

  function handleCommands(s: BattleState, commands: readonly Command[], events: SimEvent[]) {
    // Varış sırasından bağımsız olsun diye takıma göre (kararlı) sıralanır.
    const abilityCommands = commands
      .filter((c) => c.type === 'ability')
      .sort((a, b) => a.team - b.team);
    for (const c of abilityCommands) {
      const ability = balance.abilities[c.abilityId];
      if (!ability) continue;
      // Arena dışına hedeflenen komut yok sayılır ve hak tüketmez.
      if (c.x < 0 || c.x > s.arena.width || c.y < 0 || c.y > s.arena.height) continue;
      const key = `${c.team}:${c.abilityId}`;
      const used = s.abilityUses.get(key) ?? 0;
      if (used >= ability.charges) continue;
      s.abilityUses.set(key, used + 1);
      s.pending.push({
        impactTick: s.tick + secondsToTicks(ability.delay),
        team: c.team,
        ability,
        x: c.x,
        y: c.y,
      });
      events.push({ type: 'meteor', tick: s.tick, phase: 'cast', team: c.team, x: c.x, y: c.y });
    }
  }

  function collectImpacts(
    s: BattleState,
    snap: readonly UnitView[],
    hits: Hit[],
    events: SimEvent[],
  ) {
    for (const p of s.pending.filter((p) => p.impactTick === s.tick)) {
      events.push({ type: 'meteor', tick: s.tick, phase: 'impact', team: p.team, x: p.x, y: p.y });
      for (const target of enemiesWithin(s, snap, p.team, p.x, p.y, p.ability.radius)) {
        hits.push({ sourceTeam: p.team, sourceId: 'meteor', target, amount: p.ability.damage });
      }
    }
    s.pending = s.pending.filter((p) => p.impactTick > s.tick);
  }

  function attackTicks(unit: BattleUnit): number {
    let bonus = 0;
    for (const trait of unit.stats.traits) {
      if (trait.kind === 'lowHpAttackSpeed' && unit.hp < trait.hpBelowRatio * unit.stats.hp) {
        bonus += trait.attackSpeedBonus;
      }
    }
    return secondsToTicks(unit.stats.attackInterval / (1 + bonus));
  }

  function attackHits(
    s: BattleState,
    snap: readonly UnitView[],
    unit: BattleUnit,
    targetIndex: number,
  ): Hit[] {
    const target = s.units[targetIndex]!;
    const hit = (victim: BattleUnit, amount = unit.stats.damage): Hit => ({
      sourceTeam: unit.team,
      sourceId: unit.id,
      target: victim,
      amount,
    });
    const behavior = unit.stats.behavior;
    switch (behavior) {
      case 'melee':
      case 'ranged':
      case 'tank':
      case 'raider':
        return [hit(target)];
      case 'aoe': {
        const center = snap[targetIndex]!;
        const splash = unit.stats.splashRadius ?? 0;
        const sideDamage = unit.stats.damage * (unit.stats.splashDamageRatio ?? 1);
        return enemiesWithin(s, snap, unit.team, center.x, center.y, splash).map((victim) =>
          hit(victim, victim === target ? unit.stats.damage : sideDamage),
        );
      }
      default: {
        const unknown: never = behavior;
        throw new Error(`davranış uygulanmadı: ${String(unknown)}`);
      }
    }
  }

  /** En yakın (görüntüde) canlı düşmanın sırası; eşit mesafede küçük id (ilk bulunan). */
  function nearestEnemy(s: BattleState, snap: readonly UnitView[], index: number): number {
    const self = snap[index]!;
    const team = s.units[index]!.team;
    let best = -1;
    let bestDist = 0;
    s.units.forEach((other, j) => {
      const p = snap[j]!;
      if (!p.alive || other.team === team) return;
      const dx = p.x - self.x;
      const dy = p.y - self.y;
      const dist = dx * dx + dy * dy;
      if (best === -1 || dist < bestDist - EPSILON) {
        best = j;
        bestDist = dist;
      }
    });
    return best;
  }

  function skillContext(
    s: BattleState,
    snap: readonly UnitView[],
    index: number,
    trait: Trait,
    events: SimEvent[],
  ): SkillContext {
    const unit = s.units[index]!;
    return {
      tick: s.tick,
      trait,
      self: snap[index]!,
      units: snap,
      memory: unit.memory,
      emit: (event) => events.push({ ...event, type: 'skill', tick: s.tick, unitId: unit.id }),
    };
  }

  function runSkills(s: BattleState, snap: readonly UnitView[], events: SimEvent[]) {
    s.units.forEach((unit, i) => {
      if (!snap[i]!.alive) return;
      for (const trait of unit.stats.traits) {
        const hooks: SkillHooks | undefined = skills[trait.kind];
        hooks?.onTick?.(skillContext(s, snap, i, trait, events));
      }
    });
  }

  /** Trait sırasındaki ilk geçerli (görüntüde canlı düşman) özel hedefin sırası, yoksa -1. */
  function skillTarget(
    s: BattleState,
    snap: readonly UnitView[],
    index: number,
    events: SimEvent[],
  ): number {
    const unit = s.units[index]!;
    for (const trait of unit.stats.traits) {
      const hooks: SkillHooks | undefined = skills[trait.kind];
      const id = hooks?.chooseTarget?.(skillContext(s, snap, index, trait, events));
      const target = snap.findIndex((p) => p.id === id && p.alive && p.team !== unit.team);
      if (target !== -1) return target;
    }
    return -1;
  }

  /** Aşama 1: her birim görüntüye göre hedef seçer, yürür veya saldırı kararı verir. */
  function decideUnits(s: BattleState, snap: readonly UnitView[], hits: Hit[], events: SimEvent[]) {
    s.units.forEach((unit, i) => {
      const self = snap[i]!;
      if (!self.alive) return;
      if (unit.cooldown > 0) unit.cooldown -= 1;
      const chosen = skillTarget(s, snap, i, events);
      const targetIndex = chosen === -1 ? nearestEnemy(s, snap, i) : chosen;
      if (targetIndex === -1) {
        unit.state = 'idle';
        return;
      }
      const target = snap[targetIndex]!;
      const dx = target.x - self.x;
      const dy = target.y - self.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      // Menzil kenardan kenara ölçülür.
      const gap = dist - 2 * radius;
      if (gap <= unit.stats.range + EPSILON) {
        unit.state = 'attacking';
        if (unit.cooldown <= 0) {
          hits.push(...attackHits(s, snap, unit, targetIndex));
          unit.cooldown = attackTicks(unit);
        }
      } else {
        unit.state = 'moving';
        const move = Math.min(unit.stats.speed * TICK_SECONDS, gap - unit.stats.range);
        unit.x = self.x + (dx / dist) * move;
        unit.y = self.y + (dy / dist) * move;
      }
    });
  }

  function clampToArena(s: BattleState) {
    for (const u of s.units) {
      if (u.state === 'dead') continue;
      u.x = Math.min(s.arena.width - radius, Math.max(radius, u.x));
      u.y = Math.min(s.arena.height - radius, Math.max(radius, u.y));
    }
  }

  /** Aşama 2: toplanan tüm hasarlar aynı anda uygulanır. */
  function applyHits(s: BattleState, hits: readonly Hit[], events: SimEvent[]) {
    for (const h of hits) {
      const amount = Math.min(h.amount, h.target.hp);
      if (amount <= 0) continue;
      h.target.hp -= amount;
      if (!s.firstDamage) s.firstDamage = { tick: s.tick, teams: new Set() };
      if (s.firstDamage.tick === s.tick) s.firstDamage.teams.add(h.sourceTeam);
      events.push({
        type: 'damage',
        tick: s.tick,
        sourceId: h.sourceId,
        targetId: h.target.id,
        amount,
      });
    }
  }

  /** Aşama 3: ölümler en sonda, id sırasıyla. */
  function resolveDeaths(s: BattleState, events: SimEvent[]) {
    for (const u of s.units) {
      if (u.state === 'dead' || u.hp > 0) continue;
      u.hp = 0;
      u.state = 'dead';
      events.push({ type: 'death', tick: s.tick, unitId: u.id });
    }
  }

  /** Slot başına (kalan toplam can / başlangıç toplam canı) oranlarının toplamı. */
  function hpRatioScore(s: BattleState, team: Team): number {
    let score = 0;
    s.input.players[team].squad.forEach((_, slot) => {
      let start = 0;
      let remaining = 0;
      for (const u of s.units) {
        if (u.team !== team || u.slot !== slot) continue;
        start += u.stats.hp;
        remaining += u.hp;
      }
      if (start > 0) score += remaining / start;
    });
    return score;
  }

  /**
   * İlk hasarı tek takım verdiyse o kazanır (firstDamage). Belirleyici değilse (hiç hasar yok ya da
   * iki takım ilk hasarı aynı tick'te verdi) kazanan maçın tohumuyla (MatchInput.seed) seçilir (tiebreak).
   */
  function tiedOutcome(s: BattleState): Outcome {
    const teams = s.firstDamage?.teams;
    if (teams?.size === 1) {
      return { winner: teams.values().next().value!, reason: 'firstDamage', endTick: s.tick };
    }
    const winner = createRng(s.input.seed).int(0, 1) as Team;
    return { winner, reason: 'tiebreak', endTick: s.tick };
  }

  function checkOutcome(s: BattleState): Outcome | null {
    const alive = [false, false];
    for (const u of s.units) if (u.state !== 'dead') alive[u.team] = true;
    if (alive[0] && !alive[1]) return { winner: 0, reason: 'elimination', endTick: s.tick };
    if (alive[1] && !alive[0]) return { winner: 1, reason: 'elimination', endTick: s.tick };
    // İki takım aynı tick'te tükenirse de süre dolmuş gibi can oranı / ilk hasar / tiebreak uygulanır.
    if (alive[0] && s.tick < maxTicks) return null;

    const score0 = hpRatioScore(s, 0);
    const score1 = hpRatioScore(s, 1);
    if (score0 !== score1) {
      return { winner: score0 > score1 ? 0 : 1, reason: 'timeoutHpRatio', endTick: s.tick };
    }
    return tiedOutcome(s);
  }

  function frame(s: BattleState, events: SimEvent[]): SimFrame {
    return {
      tick: s.tick,
      units: s.units.map((u) => ({
        id: u.id,
        team: u.team,
        slot: u.slot,
        championId: u.championId,
        x: u.x,
        y: u.y,
        hp: u.hp,
        maxHp: u.stats.hp,
        state: u.state,
      })),
      structures: [],
      events,
    };
  }

  function slotSurvivors(s: BattleState, team: Team): SlotSurvivors[] {
    return s.input.players[team].squad.map((squadSlot, slot) => {
      const units = s.units.filter((u) => u.team === team && u.slot === slot);
      const survivors = units.filter((u) => u.state !== 'dead');
      return {
        slot,
        championId: squadSlot.championId,
        level: squadSlot.level ?? 1,
        startCount: units.length,
        dead: units.length - survivors.length,
        survivors: survivors.map((u) => ({ hp: u.hp, maxHp: u.stats.hp })),
      };
    });
  }

  return {
    init(input) {
      const arena = balance.arenas[input.arenaId];
      if (!arena) throw new Error(`bilinmeyen arena: ${input.arenaId}`);
      state = {
        input,
        arena,
        units: createUnits(input, balance),
        tick: 0,
        pending: [],
        abilityUses: new Map(),
        firstDamage: null,
        outcome: null,
      };
    },

    // Eşzamanlı tick: kararlar tick başı görüntüsünden verilir (işleme sırası sonucu etkilemez),
    // hasarlar birlikte uygulanır, ölümler en sonda işlenir.
    step(commands) {
      const s = current();
      if (s.outcome) throw new Error('savaş bitti: step çağrılamaz');
      s.tick += 1;
      const events: SimEvent[] = [];
      handleCommands(s, commands, events);

      const snap: UnitView[] = s.units.map((u) => ({
        id: u.id,
        team: u.team,
        x: u.x,
        y: u.y,
        hp: u.hp,
        alive: u.state !== 'dead',
      }));
      const hits: Hit[] = [];
      collectImpacts(s, snap, hits, events);
      runSkills(s, snap, events);
      decideUnits(s, snap, hits, events);
      separate(s.units, snap, radius);
      clampToArena(s);

      applyHits(s, hits, events);
      resolveDeaths(s, events);
      s.outcome = checkOutcome(s);
      return frame(s, events);
    },

    isFinished() {
      return current().outcome !== null;
    },

    result(): BattleResult {
      const s = current();
      if (!s.outcome) throw new Error('savaş bitmedi: önce isFinished() true olmalı');
      return { ...s.outcome, slots: [slotSurvivors(s, 0), slotSurvivors(s, 1)] };
    },
  };
}
