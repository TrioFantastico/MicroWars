// Baskın testlerinin ortak kurulum yardımcıları (yalnız testler kullanır).
import {
  applyLevel,
  balance,
  type Balance,
  type Command,
  type RaidInput,
  type RaidOrderTarget,
  type SimEvent,
  type SimFrame,
  type VillageStructure,
} from '@microwars/shared';
import { createRaidEngine } from './engine.js';

/** Hız ~0: hareket sonucu etkilemesin diye (0 şemada geçersiz). */
export const STILL = 1e-6;

export function testBalance(edit?: (b: Balance) => void): Balance {
  const b = JSON.parse(JSON.stringify(balance)) as Balance;
  edit?.(b);
  return b;
}

export interface SlotSpec {
  championId: string;
  /** Birimlerin mevcut canları. */
  hps: number[];
  level?: number;
}

export function input(b: Balance, slots: SlotSpec[], structures: VillageStructure[]): RaidInput {
  return {
    seed: 1,
    attacker: {
      team: 0,
      slots: slots.map((s, slot) => {
        const level = s.level ?? 1;
        const maxHp = applyLevel(b.champions[s.championId]!, level, b).hp;
        return {
          slot,
          championId: s.championId,
          level,
          units: s.hps.map((hp) => ({ hp, maxHp })),
          revived: 0,
        };
      }),
    },
    village: { width: b.village.width, height: b.village.height, structures },
  };
}

export const drop = (tick: number, slot: number, x: number, y: number): Command => ({
  type: 'raidDrop',
  tick,
  slot,
  x,
  y,
});

export const full = (b: Balance, championId: string, count: number) =>
  Array.from({ length: count }, () => b.champions[championId]!.hp);

/** Motoru en fazla ticks adım çalıştırır (bitince durur). */
export function stepRaid(b: Balance, raid: RaidInput, commands: Command[], ticks: number) {
  const engine = createRaidEngine(b);
  engine.init(raid);
  const frames: SimFrame[] = [];
  while (!engine.isFinished() && frames.length < ticks) {
    const tick = frames.length + 1;
    frames.push(engine.step(commands.filter((c) => c.tick === tick)));
  }
  return { engine, frames };
}

export type DamageEvent = Extract<SimEvent, { type: 'damage' }>;
export const damages = (frames: SimFrame[]): DamageEvent[] =>
  frames.flatMap((f) => f.events).filter((e): e is DamageEvent => e.type === 'damage');

export const order = (tick: number, slot: number, target: RaidOrderTarget): Command => ({
  type: 'raidOrder',
  tick,
  slot,
  target,
});

export const retreat = (tick: number): Command => ({ type: 'raidRetreat', tick });
