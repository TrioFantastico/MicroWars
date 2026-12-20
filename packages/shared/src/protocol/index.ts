import type { Resources } from '../balance/schema.js';
import type {
  AbilityId,
  BattleResult,
  ChampionId,
  Command,
  Placement,
  RaidInput,
  RaidResult,
  SimEvent,
  Squad,
  Team,
  TransitionResult,
  UnitState,
} from '../types/sim.js';

// Colyseus oda protokolü. Sunucu meydan savaşını 20 tick/sn çalıştırır,
// durumu 10 Hz yayınlar. İstemci yalnızca yerleşim, hazır ve yetenek yollar.

export const ROOM_NAME = 'match';
export const ROOM_CODE_LENGTH = 6;

/** Oda açarken (create) ve katılırken (join) gönderilen seçenekler. */
export interface CreateRoomOptions {
  /** Misafir girişinden dönen oturum anahtarı. */
  token: string;
  /** Başlangıç kadrosu; `squad` aşamasında değiştirilebilir. */
  squad: Squad;
}

export interface JoinRoomOptions extends CreateRoomOptions {
  /** 6 haneli oda kodu. */
  code: string;
}

export type MatchPhase =
  'waiting' | 'squad' | 'intro' | 'placement' | 'battle' | 'transition' | 'raid' | 'result';

// ---- Oda durum alanları (sunucuda Colyseus Schema, istemcide salt okunur) ----

export interface PlayerStateShape {
  sessionId: string;
  team: Team;
  /** Rakibin kadrosu `squad` aşaması bitene kadar boştur, sonra açılır. */
  squad: ChampionId[];
  ready: boolean;
  connected: boolean;
}

export interface UnitStateShape {
  id: number;
  team: Team;
  slot: number;
  championId: ChampionId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  state: UnitState;
}

export interface MatchStateShape {
  code: string;
  phase: MatchPhase;
  /** Aşamanın biteceği sunucu zamanı (epoch ms); geri sayım göstergesi için. */
  phaseEndsAt: number;
  /** sessionId -> oyuncu. */
  players: Map<string, PlayerStateShape>;
  battleTick: number;
  /** Birim id (string) -> birim. Yerleşim aşamasında rakibin birimleri gizlidir. */
  units: Map<string, UnitStateShape>;
  /** Kazanan takım, belli değilse -1. */
  winner: Team | -1;
}

// ---- İstemci -> sunucu mesajları ----

export const ClientMessage = {
  Squad: 'squad',
  Place: 'place',
  Ready: 'ready',
  Ability: 'ability',
  RaidDecision: 'raidDecision',
  RaidSubmit: 'raidSubmit',
} as const;
export type ClientMessageType = (typeof ClientMessage)[keyof typeof ClientMessage];

export interface ClientMessagePayloads {
  /**
   * `squad` aşamasında birden çok kez yollanabilir, son geçerli kadro kalır. Geçersizse `error`
   * (code: `invalidSquad`) döner ve önceki kadro korunur.
   */
  squad: { squad: Squad };
  place: { placements: Placement[] };
  ready: Record<string, never>;
  ability: { abilityId: AbilityId; x: number; y: number };
  /** Yalnız kazanan: baskın yapacak mı? */
  raidDecision: { raid: boolean };
  /** Baskını istemci çalıştırır; sunucu bu komutlarla yeniden simüle edip doğrular. */
  raidSubmit: { commands: Command[] };
}

// ---- Sunucu -> istemci mesajları ----

export const ServerMessage = {
  OpponentPlacements: 'opponentPlacements',
  BattleEvents: 'battleEvents',
  BattleResult: 'battleResult',
  Transition: 'transition',
  RaidStart: 'raidStart',
  Report: 'report',
  Error: 'error',
} as const;
export type ServerMessageType = (typeof ServerMessage)[keyof typeof ServerMessage];

/**
 * İstemciye iletilen savaş olayları: meteor (phase: cast | impact), birim ölümü, bina yıkılması.
 * Sim'in step() olaylarının alt kümesidir; her olay kendi tick'ini taşır.
 */
export type BattleEvent = Extract<SimEvent, { type: 'meteor' | 'death' | 'buildingDestroyed' }>;

export interface MatchReport {
  winner: Team;
  battle: BattleResult;
  raid: RaidResult | null;
  /** Kazanılan toplam (sistem üretimi dahil). */
  earned: Resources;
  /** Savunmacıdan gerçek transfer (kasanın en fazla %5'i). */
  defenderLoss: Resources;
  conquestBonus: Resources | null;
}

export interface ServerMessagePayloads {
  /** Yerleşim geri sayımı bitince rakibin dizilimi açılır. */
  opponentPlacements: { team: Team; placements: Placement[] };
  /** Son yayından beri biriken olaylar, tick sırasıyla. Olay yoksa mesaj gönderilmez. */
  battleEvents: { events: BattleEvent[] };
  battleResult: BattleResult;
  transition: TransitionResult;
  raidStart: RaidInput;
  report: MatchReport;
  error: { code: string; message: string };
}
