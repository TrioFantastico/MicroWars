import { describe, expect, expectTypeOf, it } from 'vitest';
import type { SimEvent, SimFrame } from '../types/sim.js';
import { ServerMessage, type BattleEvent, type ServerMessagePayloads } from './index.js';

// expectTypeOf denetimleri `pnpm typecheck` sırasında çalışır.
describe('battleEvents', () => {
  it("olay tipi sim'in step() olaylarının alt kümesidir", () => {
    expectTypeOf<BattleEvent>().toExtend<SimFrame['events'][number]>();
    expectTypeOf<BattleEvent['type']>().toEqualTypeOf<
      'damage' | 'meteor' | 'death' | 'buildingDestroyed' | 'skill'
    >();
    expectTypeOf<Extract<BattleEvent, { type: 'meteor' }>['phase']>().toEqualTypeOf<
      'cast' | 'impact'
    >();
    expectTypeOf<BattleEvent['tick']>().toEqualTypeOf<number>();
    expectTypeOf<Extract<BattleEvent, { type: 'damage' }>>().toEqualTypeOf<
      Extract<SimEvent, { type: 'damage' }>
    >();
    expectTypeOf<Extract<BattleEvent, { type: 'skill' }>>().toEqualTypeOf<
      Extract<SimEvent, { type: 'skill' }>
    >();
    expectTypeOf<Extract<BattleEvent, { type: 'skill' }>['phase']>().toEqualTypeOf<
      'start' | 'end'
    >();
    expectTypeOf<Extract<SimEvent, { type: 'loot' }>>().not.toExtend<BattleEvent>();
  });

  it('mesaj adı ve yükü eşleşir', () => {
    expect(ServerMessage.BattleEvents).toBe('battleEvents');
    expectTypeOf<ServerMessagePayloads[typeof ServerMessage.BattleEvents]>().toEqualTypeOf<{
      events: BattleEvent[];
    }>();
  });
});
