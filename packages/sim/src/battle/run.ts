import type { Balance, BattleResult, Command, MatchInput, SimFrame } from '@microwars/shared';
import { createBattleEngine } from './engine.js';

export interface BattleRun {
  result: BattleResult;
  /** frames[i].tick === i + 1. */
  frames: SimFrame[];
}

/** Savaşı baştan sona çalıştırır; her komut, tick'i frame.tick'e eşit olan adımda uygulanır. */
export function runBattle(
  balance: Balance,
  input: MatchInput,
  commands: readonly Command[] = [],
): BattleRun {
  const engine = createBattleEngine(balance);
  engine.init(input);
  const frames: SimFrame[] = [];
  while (!engine.isFinished()) {
    const tick = frames.length + 1;
    frames.push(engine.step(commands.filter((c) => c.tick === tick)));
  }
  return { result: engine.result(), frames };
}
