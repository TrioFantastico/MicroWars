import type { Balance, MatchPhase } from '@microwars/shared';

/** Aşama sırası; result son aşamadır. */
const NEXT_PHASE: Record<MatchPhase, MatchPhase | null> = {
  waiting: 'intro',
  squad: 'intro',
  intro: 'placement',
  placement: 'battle',
  battle: 'transition',
  transition: 'raid',
  raid: 'result',
  result: null,
};

export function nextPhase(phase: MatchPhase): MatchPhase | null {
  return NEXT_PHASE[phase];
}

/** Aşamanın süresi (ms); süresiz aşamalarda null. Savaşta en uzun süredir, bitişi motor belirler. */
export function phaseDurationMs(phase: MatchPhase, { timings }: Balance): number | null {
  const seconds: Record<MatchPhase, number | null> = {
    waiting: null,
    squad: timings.squadSeconds,
    intro: timings.introSeconds,
    placement: timings.placementSeconds,
    battle: timings.battleMaxSeconds,
    transition: timings.transitionSeconds,
    raid: timings.raidMaxSeconds,
    result: null,
  };
  const value = seconds[phase];
  return value === null ? null : value * 1000;
}
