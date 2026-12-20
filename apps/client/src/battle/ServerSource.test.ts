import type { BattleResult, SimEvent, SimFrame } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { ServerSource } from './ServerSource';

const frame = (tick: number): SimFrame => ({ tick, units: [], structures: [], events: [] });
const death = (tick: number): SimEvent => ({ type: 'death', tick, unitId: 1 }) as SimEvent;
const result = { winner: 0 } as BattleResult;

function record(source: ServerSource): string[] {
  const log: string[] = [];
  source.onFrame((f) => log.push(`f${f.tick}`));
  source.onEvents((e) => log.push(`e${e.length}`));
  source.onEnd(() => log.push('end'));
  return log;
}

describe('ServerSource', () => {
  it('aralık 100 ms', () => {
    expect(new ServerSource().frameIntervalMs).toBe(100);
  });

  it('start öncesi gelenleri sırayla tamponlar, start ile verir', () => {
    const source = new ServerSource();
    source.pushFrame(frame(1));
    source.pushEvents([death(1)]);
    source.pushFrame(frame(2));
    source.pushResult(result);
    const log = record(source);
    expect(log).toEqual([]);
    source.start();
    expect(log).toEqual(['f1', 'e1', 'f2', 'end']);
  });

  it('start sonrası gelenler hemen iletilir; boş olay listesi atlanır', () => {
    const source = new ServerSource();
    const log = record(source);
    source.start();
    source.pushEvents([]);
    source.pushFrame(frame(7));
    expect(log).toEqual(['f7']);
  });

  it('stop sonrası hiçbir şey iletilmez', () => {
    const source = new ServerSource();
    const log = record(source);
    source.start();
    source.stop();
    source.pushFrame(frame(1));
    source.pushResult(result);
    source.start();
    expect(log).toEqual([]);
  });
});
