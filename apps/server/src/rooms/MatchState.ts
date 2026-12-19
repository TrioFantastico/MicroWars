import { schema, t } from '@colyseus/schema';
import type { MatchPhase, Team, UnitState as UnitAction } from '@microwars/shared';

// MatchStateShape (@microwars/shared/protocol) alanlarının Colyseus karşılığı.
export const PlayerState = schema(
  {
    sessionId: t.string().default(''),
    team: t.uint8<Team>().default(0),
    squad: t.array('string'),
    ready: t.boolean().default(false),
    connected: t.boolean().default(true),
  },
  'PlayerState',
);
export type PlayerState = InstanceType<typeof PlayerState>;

export const UnitState = schema(
  {
    id: t.uint16().default(0),
    team: t.uint8<Team>().default(0),
    slot: t.uint8().default(0),
    championId: t.string().default(''),
    x: t.float32().default(0),
    y: t.float32().default(0),
    hp: t.float32().default(0),
    maxHp: t.float32().default(0),
    state: t.string<UnitAction>().default('idle'),
  },
  'UnitState',
);
export type UnitState = InstanceType<typeof UnitState>;

export const MatchState = schema(
  {
    code: t.string().default(''),
    phase: t.string<MatchPhase>().default('waiting'),
    phaseEndsAt: t.number().default(0),
    battleTick: t.uint32().default(0),
    units: t.map(UnitState),
    winner: t.int8<Team | -1>().default(-1),
    players: t.map(PlayerState),
  },
  'MatchState',
);
export type MatchState = InstanceType<typeof MatchState>;

export function createInitialState(): MatchState {
  return new MatchState();
}
