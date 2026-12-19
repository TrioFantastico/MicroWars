import {
  balance,
  type BattleResult,
  type ChampionId,
  type MatchPhase,
  type Placement,
  type Team,
} from '@microwars/shared';

/** Menüde seçilen oyun biçimi. Online bağlantı PR 5'te (ServerSource) gelir. */
export type MatchIntent =
  { kind: 'training' } | { kind: 'create' } | { kind: 'join'; code: string };

/** Sahneler arasında paylaşılan istemci durumu (tek oyun oturumu). */
export interface ClientSession {
  intent: MatchIntent;
  squad: readonly ChampionId[];
  team: Team;
  /** Savaşın sonucu; yalnızca sim/sunucudan gelir. */
  battleResult?: BattleResult;
  /** balance.arenas anahtarı; online'da sunucudan gelir. */
  arenaId: string;
  /** Rakibin kadrosu (yalnızca slotlar; dizilimi gizli). Online'da sunucudan gelir. */
  opponentSquad: readonly ChampionId[];
  /** Oyuncunun kendi yerleşimi (dünya koordinatı); kalanlar varsayılan sıraya konur. */
  placements: readonly Placement[];
  /** Online'da sunucunun aşama bitiş zamanı (epoch ms); yoksa sayaç yereldir. */
  phaseEndsAt?: number;
}

/** Şimdilik tek arena: balance.json'daki ilk arena. */
const DEFAULT_ARENA_ID = Object.keys(balance.arenas)[0] ?? '';

/** Antrenman rakibinin kadrosu: balance.json'daki ilk slotCount şampiyon. */
export const TRAINING_OPPONENT_SQUAD: readonly ChampionId[] = Object.keys(balance.champions).slice(
  0,
  balance.squad.slotCount,
);

/** Yalnızca geliştirme modunda `?team=1` ile takım 1 görünümü denenir. */
function initialTeam(): Team {
  if (!import.meta.env.DEV || typeof location === 'undefined') return 0;
  return new URLSearchParams(location.search).get('team') === '1' ? 1 : 0;
}

function freshSession(intent: MatchIntent): ClientSession {
  return {
    intent,
    squad: [],
    team: initialTeam(),
    arenaId: DEFAULT_ARENA_ID,
    opponentSquad: TRAINING_OPPONENT_SQUAD,
    placements: [],
  };
}

let current: ClientSession = freshSession({ kind: 'training' });

export function getSession(): ClientSession {
  return current;
}

export function updateSession(patch: Partial<ClientSession>): ClientSession {
  current = { ...current, ...patch };
  return current;
}

export function resetSession(intent: MatchIntent): ClientSession {
  current = freshSession(intent);
  return current;
}

/** Oturumdaki arenanın balance.json kaydı. */
export function currentArena() {
  const arena = balance.arenas[current.arenaId];
  if (!arena) throw new Error(`bilinmeyen arena: ${current.arenaId}`);
  return arena;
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
