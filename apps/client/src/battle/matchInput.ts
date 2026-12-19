import type { ChampionId, MatchInput, Placement, PlayerSetup, Team } from '@microwars/shared';

export interface LocalMatchSetup {
  seed: number;
  arenaId: string;
  team: Team;
  squad: readonly ChampionId[];
  placements: readonly Placement[];
  opponentSquad: readonly ChampionId[];
}

/**
 * Yerel savaş girdisi: kendi kadro + yerleşim, rakip kadro + boş yerleşim (varsayılan sırayı
 * sim kurar). players dizisi takım sırasına göre.
 */
export function buildLocalMatchInput(setup: LocalMatchSetup): MatchInput {
  const own: PlayerSetup = {
    squad: setup.squad.map((championId) => ({ championId })),
    placements: setup.placements,
  };
  const enemy: PlayerSetup = {
    squad: setup.opponentSquad.map((championId) => ({ championId })),
    placements: [],
  };
  return {
    seed: setup.seed,
    arenaId: setup.arenaId,
    players: setup.team === 0 ? [own, enemy] : [enemy, own],
  };
}
