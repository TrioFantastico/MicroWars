// Meydan testlerinin ortak kurulum yardımcıları (yalnız testler kullanır).
import {
  balance,
  type Balance,
  type ChampionId,
  type Command,
  type Level,
  type MatchInput,
  type PlayerSetup,
  type SimEvent,
  type SimFrame,
} from '@microwars/shared';
import { createBattleEngine } from './engine.js';
import type { SkillTable } from './skills.js';

export type DamageEvent = Extract<SimEvent, { type: 'damage' }>;

/** Tek asker: her biri kendi slotunda, verilen konumda. */
export interface Spawn {
  championId: ChampionId;
  x: number;
  y: number;
  level?: Level;
}

export type BalancePatch = (b: Balance) => void;

/** Her slotta tek asker olsun diye kapasiteler 1; patch ile senaryoya özel değer verilir. */
export function testBalance(patch?: BalancePatch): Balance {
  const b = JSON.parse(JSON.stringify(balance)) as Balance;
  for (const champion of Object.values(b.champions)) champion.capacity = 1;
  patch?.(b);
  return b;
}

/** Hareketin sonucu etkilememesi gereken senaryolar için (meteor, barbar). */
export const frozen: BalancePatch = (b) => {
  for (const champion of Object.values(b.champions)) champion.speed = 1e-6;
};

export const maxSeconds =
  (seconds: number): BalancePatch =>
  (b) => {
    b.timings.battleMaxSeconds = seconds;
  };

export function team(spawns: Spawn[]): PlayerSetup {
  return {
    squad: spawns.map(({ championId, level }) => ({ championId, level })),
    placements: spawns.map(({ x, y }, slot) => ({ slot, x, y, count: 1 })),
  };
}

export function match(team0: Spawn[], team1: Spawn[], seed = 1): MatchInput {
  return { seed, arenaId: 'acik_ova', players: [team(team0), team(team1)] };
}

/** Savaşı en fazla `ticks` adım oynatır; frames[i].tick === i + 1. */
export function play(
  b: Balance,
  input: MatchInput,
  commands: Command[],
  ticks: number,
  skills?: SkillTable,
): SimFrame[] {
  const engine = createBattleEngine(b, skills);
  engine.init(input);
  const frames: SimFrame[] = [];
  while (frames.length < ticks && !engine.isFinished()) {
    const tick = frames.length + 1;
    frames.push(engine.step(commands.filter((c) => c.tick === tick)));
  }
  return frames;
}

export function damageEvents(frames: SimFrame[]): DamageEvent[] {
  return frames.flatMap((f) => f.events.filter((e): e is DamageEvent => e.type === 'damage'));
}
