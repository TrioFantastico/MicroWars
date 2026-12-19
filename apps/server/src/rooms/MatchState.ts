import { schema, t } from '@colyseus/schema';
import type { MatchPhase, Team } from '@microwars/shared';

// MatchStateShape (@microwars/shared/protocol) alanlarının Colyseus karşılığı.
// units, savaş döngüsüyle birlikte eklenecek (parça C, PR 4).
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

export const MatchState = schema(
  {
    code: t.string().default(''),
    phase: t.string<MatchPhase>().default('waiting'),
    phaseEndsAt: t.number().default(0),
    battleTick: t.uint32().default(0),
    winner: t.int8<Team | -1>().default(-1),
    players: t.map(PlayerState),
  },
  'MatchState',
);
export type MatchState = InstanceType<typeof MatchState>;

export function createInitialState(): MatchState {
  return new MatchState();
}
