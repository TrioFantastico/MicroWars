import type { ChampionId, MatchPhase, Team } from '@microwars/shared';

/** Menüde seçilen oyun biçimi. Online bağlantı PR 6'da (ServerSource) gelir. */
export type MatchIntent =
  { kind: 'training' } | { kind: 'create' } | { kind: 'join'; code: string };

/** Sahneler arasında paylaşılan istemci durumu (tek oyun oturumu). */
export interface ClientSession {
  intent: MatchIntent;
  squad: readonly ChampionId[];
  team: Team;
  winner: Team | -1;
}

let current: ClientSession = { intent: { kind: 'training' }, squad: [], team: 0, winner: -1 };

export function getSession(): ClientSession {
  return current;
}

export function updateSession(patch: Partial<ClientSession>): ClientSession {
  current = { ...current, ...patch };
  return current;
}

export function resetSession(intent: MatchIntent): ClientSession {
  current = { intent, squad: [], team: 0, winner: -1 };
  return current;
}

/** Sahne anahtarları; main.ts'deki sahne listesiyle aynı. */
export const SceneKey = {
  Boot: 'Boot',
  Menu: 'Menu',
  Squad: 'Squad',
  Intro: 'Intro',
  Placement: 'Placement',
  Battle: 'Battle',
  Result: 'Result',
} as const;
export type SceneKey = (typeof SceneKey)[keyof typeof SceneKey];

/**
 * Sunucu aşaması → sahne. Geçiş ve baskın Blok 2'de; o zamana kadar sonuç gösterilir.
 * 'waiting' kadro/bekleme ekranıdır.
 */
export const PHASE_SCENE: Record<MatchPhase, SceneKey> = {
  waiting: SceneKey.Squad,
  intro: SceneKey.Intro,
  placement: SceneKey.Placement,
  battle: SceneKey.Battle,
  transition: SceneKey.Result,
  raid: SceneKey.Result,
  result: SceneKey.Result,
};
