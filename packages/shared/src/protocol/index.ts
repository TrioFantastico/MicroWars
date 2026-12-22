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
  /** Eşleşmeden önce kilitlenen kadro. */
  squad: Squad;
}

export interface JoinRoomOptions extends CreateRoomOptions {
  /** 6 haneli oda kodu. */
  code: string;
}

export type MatchPhase =
  'waiting' | 'intro' | 'placement' | 'battle' | 'transition' | 'raid' | 'result';

// ---- Oda durum alanları (sunucuda Colyseus Schema, istemcide salt okunur) ----

export interface PlayerStateShape {
  sessionId: string;
  team: Team;
  /** Rakibin kadrosu baştan görünür. */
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
  Place: 'place',
  Ready: 'ready',
  Ability: 'ability',
  RaidDecision: 'raidDecision',
  RaidSubmit: 'raidSubmit',
} as const;
export type ClientMessageType = (typeof ClientMessage)[keyof typeof ClientMessage];

export interface ClientMessagePayloads {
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
 * İstemciye iletilen savaş olayları: hasar, meteor (phase: cast | impact), birim ölümü, bina
 * yıkılması, karakter özelliği (skill, phase: start | end). Hasarda sunucu yalnız menzilli birimlerin (ranged, aoe) vuruşlarını yollar.
 * Sim'in step() olaylarının alt kümesidir; her olay kendi tick'ini taşır.
 */
export type BattleEvent = Extract<
  SimEvent,
  { type: 'damage' | 'meteor' | 'death' | 'buildingDestroyed' | 'skill' }
>;

export interface MatchReport {
  winner: Team;
  battle: BattleResult;
  raid: RaidResult | null;
  /** Kazanılan toplam (sistem üretimi dahil). */
  earned: Resources;
  /** Savunmacıdan gerçek transfer (kasanın en fazla %5'i). */
  defenderLoss: Resources;
  conquestBonus: Resources | null;
  /**
   * Yalnız baskın yapıldıysa (`raid` dolu): sunucunun doğrulamada kullandığı girdi ve komutlar.
   * Aynı girdi ve komutlar sim'de `raid` sonucunu birebir üretir.
   */
  replay?: { input: RaidInput; commands: Command[] };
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
