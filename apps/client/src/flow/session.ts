import {
  balance,
  type BattleResult,
  type ChampionId,
  type MatchReport,
  type Placement,
  type RaidInput,
  type RaidResult,
  type Team,
  type TransitionResult,
} from '@microwars/shared';
import { loadSquad, saveSquad, squadStorageKey } from './savedSquad';

/** Menüde seçilen oyun biçimi: antrenman yerel sim, diğerleri sunucuya bağlanır. */
export type MatchIntent =
  { kind: 'training' } | { kind: 'create' } | { kind: 'quick' } | { kind: 'join'; code: string };

/** Sahneler arasında paylaşılan istemci durumu (tek oyun oturumu). */
export interface ClientSession {
  intent: MatchIntent;
  squad: readonly ChampionId[];
  team: Team;
  /** Savaşın sonucu; yalnızca sim/sunucudan gelir. */
  battleResult?: BattleResult;
  /** Antrenmanda kazanınca sim'in geçiş sonucu (baskın kadrosu). */
  transitionResult?: TransitionResult;
  /** Baskının ham sonucu (sim'den). */
  raidResult?: RaidResult;
  /** Online: sunucunun raidStart'ı (değiştirilmeden motora verilir). */
  raidInput?: RaidInput;
  /** Online: maç raporu (sunucudan). */
  report?: MatchReport;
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

const CHAMPION_IDS: readonly ChampionId[] = Object.keys(balance.champions);
/** Bedelsiz (unlockCost 0) şampiyonlar, balance sırasıyla; varsayılan kadro bunlardan kurulur. */
const FREE_CHAMPION_IDS: readonly ChampionId[] = CHAMPION_IDS.filter(
  (id) => balance.champions[id]?.unlockCost === 0,
);

function squadStore(): { storage: Storage | null; key: string } {
  const storage = typeof localStorage === 'undefined' ? null : localStorage;
  const search = typeof location === 'undefined' ? '' : location.search;
  return { storage, key: squadStorageKey(search, import.meta.env.DEV) };
}

/** Menüdeki kadro: localStorage'dan; yoksa veya geçersizse bedelsiz şampiyonlardan varsayılan. */
export function getSavedSquad(): ChampionId[] {
  const { storage, key } = squadStore();
  return loadSquad(storage, key, balance.squad, CHAMPION_IDS, FREE_CHAMPION_IDS);
}

/** Kadroyu kaydeder ve oturuma yazar; eksik/geçersizse kaydetmez ve false döner. */
export function setSavedSquad(squad: readonly (ChampionId | null)[]): boolean {
  const { storage, key } = squadStore();
  if (!saveSquad(storage, key, squad, balance.squad, CHAMPION_IDS)) return false;
  updateSession({ squad: getSavedSquad() });
  return true;
}

function freshSession(intent: MatchIntent): ClientSession {
  return {
    intent,
    squad: getSavedSquad(),
    team: initialTeam(),
    arenaId: DEFAULT_ARENA_ID,
    opponentSquad: TRAINING_OPPONENT_SQUAD,
    placements: [],
  };
}

/** Oda aç / katıl / hızlı maç: aşamaları sunucu sürer. */
export function isOnline(session: ClientSession): boolean {
  return session.intent.kind !== 'training';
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
  Transition: 'Transition',
  Raid: 'Raid',
  RaidResult: 'RaidResult',
  Result: 'Result',
  /** Online bekleme ekranı (rakip karar veriyor, rakip saldırıyor, rapor bekleniyor). */
  Waiting: 'Waiting',
  Lobby: 'Lobby',
  /** Köy ekranı (Menü → Köyüm). */
  Village: 'Village',
  Error: 'Error',
  /** Geliştirme: ?sestest=1 ses listesi. */
  SoundTest: 'SoundTest',
  /** Her sahnenin üstünde duran bağlantı bandı. */
  Status: 'Status',
} as const;
export type SceneKey = (typeof SceneKey)[keyof typeof SceneKey];
