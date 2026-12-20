import { describe, expectTypeOf, it } from 'vitest';
import type { RaidInput } from '../types/sim.js';
import type { ClientMessagePayloads, MatchReport, ServerMessagePayloads } from './index.js';

// expectTypeOf denetimleri `pnpm typecheck` sırasında çalışır.
describe('report.replay', () => {
  type Replay = NonNullable<MatchReport['replay']>;

  it('isteğe bağlıdır; girdi raidStart, komutlar raidSubmit ile aynı tiptedir', () => {
    expectTypeOf<Omit<MatchReport, 'replay'>>().toExtend<MatchReport>();
    expectTypeOf<Replay['input']>().toEqualTypeOf<RaidInput>();
    expectTypeOf<Replay['input']>().toEqualTypeOf<ServerMessagePayloads['raidStart']>();
    expectTypeOf<Replay['commands']>().toEqualTypeOf<
      ClientMessagePayloads['raidSubmit']['commands']
    >();
  });
});
