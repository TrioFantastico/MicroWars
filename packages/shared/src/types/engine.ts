import type { Balance } from '../balance/schema.js';
import type {
  BattleResult,
  Command,
  MatchInput,
  RaidInput,
  RaidResult,
  SimFrame,
  TransitionResult,
} from './sim.js';

/**
 * Sunucu ve istemcinin bağlandığı motor arayüzü. Gerçek motor packages/sim'de.
 * Kullanım: init(input) -> her tick step(oTickteKomutlar) -> isFinished() -> result().
 */
export interface SimEngine<TInput, TResult> {
  init(input: TInput): void;
  /** Bir tick ilerletir. commands yalnızca bu tick'e ait komutlardır. */
  step(commands: readonly Command[]): SimFrame;
  isFinished(): boolean;
  /** isFinished() true olmadan çağrılırsa hata fırlatır. */
  result(): TResult;
}

export type BattleEngine = SimEngine<MatchInput, BattleResult>;
export type RaidEngine = SimEngine<RaidInput, RaidResult>;

export type BattleEngineFactory = (balance: Balance) => BattleEngine;
export type RaidEngineFactory = (balance: Balance) => RaidEngine;

/** Geçiş saf bir fonksiyondur: kazananın baskın kadrosunu üretir. */
export type TransitionFn = (result: BattleResult, balance: Balance) => TransitionResult;
