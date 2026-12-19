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
} from '@microwars/shared';
import { createUnits, type BattleUnit } from './units.js';

const TICK_SECONDS = TICK_MS / 1000;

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
  /** "İlk hasar" kuralı için: ilk hasarı veren takım, hasar anında kaydedilir. */
  firstDamageTeam: Team | null;
  outcome: Outcome | null;
}

/** Meydan savaşı motoru. Sunucu init -> her tick step -> isFinished -> result akışıyla kullanır. */
export function createBattleEngine(balance: Balance): BattleEngine {
  const radius = balance.battle.unitRadius;
  const maxTicks = secondsToTicks(balance.timings.battleMaxSeconds);
  let state: BattleState | null = null;

  function current(): BattleState {
    if (!state) throw new Error('motor başlatılmadı: önce init çağrılmalı');
    return state;
  }

  function dealDamage(
    s: BattleState,
    events: SimEvent[],
    sourceTeam: Team,
    sourceId: number | string,
    target: BattleUnit,
    rawAmount: number,
  ): void {
    const amount = Math.min(rawAmount, target.hp);
    if (amount <= 0) return;
    target.hp -= amount;
    if (s.firstDamageTeam === null) s.firstDamageTeam = sourceTeam;
    events.push({ type: 'damage', tick: s.tick, sourceId, targetId: target.id, amount });
    if (target.hp <= 0) {
      target.hp = 0;
      target.state = 'dead';
      events.push({ type: 'death', tick: s.tick, unitId: target.id });
    }
  }

  /** Bir noktanın çevresindeki canlı düşmanlar, id sırasıyla. */
  function enemiesWithin(s: BattleState, team: Team, x: number, y: number, r: number) {
    return s.units.filter((u) => {
      if (u.state === 'dead' || u.team === team) return false;
      const dx = u.x - x;
      const dy = u.y - y;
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

  function resolveImpacts(s: BattleState, events: SimEvent[]) {
    for (const p of s.pending.filter((p) => p.impactTick === s.tick)) {
      events.push({ type: 'meteor', tick: s.tick, phase: 'impact', team: p.team, x: p.x, y: p.y });
      for (const target of enemiesWithin(s, p.team, p.x, p.y, p.ability.radius)) {
        dealDamage(s, events, p.team, 'meteor', target, p.ability.damage);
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

  function attack(s: BattleState, events: SimEvent[], unit: BattleUnit, target: BattleUnit) {
    const behavior = unit.stats.behavior;
    switch (behavior) {
      case 'melee':
      case 'ranged':
      case 'tank':
      case 'raider':
        dealDamage(s, events, unit.team, unit.id, target, unit.stats.damage);
        return;
      case 'aoe': {
        const splash = unit.stats.splashRadius ?? 0;
        for (const victim of enemiesWithin(s, unit.team, target.x, target.y, splash)) {
          dealDamage(s, events, unit.team, unit.id, victim, unit.stats.damage);
        }
        return;
      }
      default: {
        const unknown: never = behavior;
        throw new Error(`davranış uygulanmadı: ${String(unknown)}`);
      }
    }
  }

  /** En yakın canlı düşman; eşit mesafede küçük id (units id sıralı olduğundan ilk bulunan). */
  function nearestEnemy(s: BattleState, unit: BattleUnit): BattleUnit | null {
    let best: BattleUnit | null = null;
    let bestDist = 0;
    for (const other of s.units) {
      if (other.state === 'dead' || other.team === unit.team) continue;
      const dx = other.x - unit.x;
      const dy = other.y - unit.y;
      const dist = dx * dx + dy * dy;
      if (best === null || dist < bestDist) {
        best = other;
        bestDist = dist;
      }
    }
    return best;
  }

  function actUnits(s: BattleState, events: SimEvent[]) {
    for (const unit of s.units) {
      if (unit.state === 'dead') continue;
      if (unit.cooldown > 0) unit.cooldown -= 1;
      const target = nearestEnemy(s, unit);
      if (!target) {
        unit.state = 'idle';
        continue;
      }
      const dx = target.x - unit.x;
      const dy = target.y - unit.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      // Menzil kenardan kenara ölçülür.
      const gap = dist - 2 * radius;
      if (gap <= unit.stats.range) {
        unit.state = 'attacking';
        if (unit.cooldown <= 0) {
          attack(s, events, unit, target);
          unit.cooldown = attackTicks(unit);
        }
      } else {
        unit.state = 'moving';
        const move = Math.min(unit.stats.speed * TICK_SECONDS, gap - unit.stats.range);
        unit.x += (dx / dist) * move;
        unit.y += (dy / dist) * move;
      }
    }
  }

  /** Üst üste binen canlı birimleri fark vektörü boyunca eşit iter. */
  function separate(s: BattleState) {
    const minDist = 2 * radius;
    const alive = s.units.filter((u) => u.state !== 'dead');
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i]!;
      for (let j = i + 1; j < alive.length; j++) {
        const b = alive[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        if (distSq >= minDist * minDist) continue;
        const dist = Math.sqrt(distSq);
        // Sıfır mesafede sabit yön: küçük id -x, büyük id +x.
        const nx = dist === 0 ? 1 : dx / dist;
        const ny = dist === 0 ? 0 : dy / dist;
        const push = (minDist - dist) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }

  function clampToArena(s: BattleState) {
    for (const u of s.units) {
      if (u.state === 'dead') continue;
      u.x = Math.min(s.arena.width - radius, Math.max(radius, u.x));
      u.y = Math.min(s.arena.height - radius, Math.max(radius, u.y));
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

  function checkOutcome(s: BattleState): Outcome | null {
    const alive = [false, false];
    for (const u of s.units) if (u.state !== 'dead') alive[u.team] = true;
    if (alive[0] && !alive[1]) return { winner: 0, reason: 'elimination', endTick: s.tick };
    if (alive[1] && !alive[0]) return { winner: 1, reason: 'elimination', endTick: s.tick };
    // İki takım aynı tick'te tükenirse de süre dolmuş gibi can oranı / ilk hasar uygulanır.
    if (alive[0] && s.tick < maxTicks) return null;

    const score0 = hpRatioScore(s, 0);
    const score1 = hpRatioScore(s, 1);
    if (score0 !== score1) {
      return { winner: score0 > score1 ? 0 : 1, reason: 'timeoutHpRatio', endTick: s.tick };
    }
    // Hiç hasar verilmemişse (pratikte olmaz) beraberlik olmasın diye takım 0.
    return { winner: s.firstDamageTeam ?? 0, reason: 'firstDamage', endTick: s.tick };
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
        firstDamageTeam: null,
        outcome: null,
      };
    },

    step(commands) {
      const s = current();
      if (s.outcome) throw new Error('savaş bitti: step çağrılamaz');
      s.tick += 1;
      const events: SimEvent[] = [];
      handleCommands(s, commands, events);
      resolveImpacts(s, events);
      actUnits(s, events);
      separate(s);
      clampToArena(s);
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
