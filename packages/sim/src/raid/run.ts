import type { Balance, Command, RaidInput, RaidResult, SimFrame } from '@microwars/shared';
import { createRaidEngine } from './engine.js';

export interface RaidRun {
  result: RaidResult;
  /** frames[i].tick === i + 1. */
  frames: SimFrame[];
}

/** Baskını baştan sona çalıştırır; her komut, tick'i frame.tick'e eşit olan adımda uygulanır. */
export function runRaid(
  balance: Balance,
  input: RaidInput,
  commands: readonly Command[] = [],
): RaidRun {
  const engine = createRaidEngine(balance);
  engine.init(input);
  const frames: SimFrame[] = [];
  while (!engine.isFinished()) {
    const tick = frames.length + 1;
    frames.push(engine.step(commands.filter((c) => c.tick === tick)));
  }
  return { result: engine.result(), frames };
}
