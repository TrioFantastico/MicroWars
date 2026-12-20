import Phaser from 'phaser';
import { Client, CloseCode, type Room } from '@colyseus/sdk';
import {
  ClientMessage,
  ROOM_NAME,
  ServerMessage,
  type BattleEvent,
  type BattleResult,
  type ChampionId,
  type ClientMessagePayloads,
  type CreateRoomOptions,
  type MatchPhase,
  type Placement,
  type PlayerStateShape,
  type ServerMessagePayloads,
  type UnitStateShape,
} from '@microwars/shared';
import { ServerSource } from '../battle/ServerSource';
import { sceneForPhase } from '../flow/onlinePhase';
import { getSession, SceneKey, updateSession } from '../flow/session';
import { guestLogin } from './auth';
import { ServerClock } from './clock';
import { getDeviceId } from './device';
import {
  classifyJoinError,
  isAbilityRejection,
  NET_ERROR_TEXT,
  serverErrorNotice,
  type NetErrorKind,
} from './errors';
import { serverEndpoints, type ServerEndpoints } from './serverUrl';
import { stateToFrame } from './stateFrame';

/** Kök .env VITE_SERVER_URL (ws/wss, ör. tünel); yoksa yerel geliştirme sunucusu. */
const SERVER_URL: string = import.meta.env.VITE_SERVER_URL ?? 'ws://localhost:2567';

/** Şemadan çözülen oda durumu (salt okunur); MapSchema/ArraySchema yinelenebilir. */
interface RoomState {
  code: string;
  phase: MatchPhase;
  phaseEndsAt: number;
  battleTick: number;
  players: { get(key: string): PlayerView | undefined; values(): Iterable<PlayerView> };
  units: { size: number; values(): Iterable<UnitStateShape> };
}
type PlayerView = Omit<PlayerStateShape, 'squad'> & { squad: Iterable<ChampionId> };

export class NetError extends Error {
  constructor(readonly kind: NetErrorKind) {
    super(NET_ERROR_TEXT[kind]);
  }
}

let active: OnlineMatch | null = null;

/** Açık online maç (yoksa null). */
export function currentMatch(): OnlineMatch | null {
  return active;
}

/** Odadan çıkar (Menü'ye dönerken). */
export function leaveMatch(): void {
  active?.leave();
}

/**
 * Misafir girişi + oda açma/katılma. Hata NetError olarak fırlar.
 * Token yalnızca oda seçeneklerinde gider.
 */
export async function connectMatch(game: Phaser.Game): Promise<OnlineMatch> {
  leaveMatch();
  const session = getSession();
  let endpoints: ServerEndpoints;
  let token: string;
  try {
    endpoints = serverEndpoints(SERVER_URL);
    ({ token } = await guestLogin(endpoints.http, getDeviceId()));
  } catch {
    throw new NetError('unreachable');
  }
  const options: CreateRoomOptions = { token, squad: [...session.squad] };
  const client = new Client(endpoints.ws);
  let room: Room;
  try {
    room =
      session.intent.kind === 'join'
        ? await client.joinById(session.intent.code, options)
        : await client.create(ROOM_NAME, options);
  } catch (error) {
    throw new NetError(classifyJoinError(error));
  }
  active = new OnlineMatch(game, room);
  return active;
}

/**
 * Bağlı oda: durumu dinler, sahneleri sunucu aşamasına göre değiştirir, savaş verisini
 * ServerSource'a aktarır. Yeniden bağlanma sonraki PR'da; kopma hata ekranına götürür.
 */
export class OnlineMatch {
  /** Savaş kaynağı; sahne hazır olmadan gelen veri burada tamponlanır. */
  readonly source = new ServerSource((abilityId, x, y) => {
    const payload: ClientMessagePayloads['ability'] = { abilityId, x, y };
    this.send(ClientMessage.Ability, payload);
  });
  private readonly clock = new ServerClock();
  private phase: MatchPhase | undefined;
  private lastTick = 0;
  private left = false;
  private noticeListener?: (text: string) => void;

  constructor(
    private readonly game: Phaser.Game,
    private readonly room: Room,
  ) {
    // Bu PR'da otomatik yeniden bağlanma kapalı: kopunca onLeave hemen çalışır.
    room.reconnection.enabled = false;
    room.onStateChange((state: RoomState) => this.onState(state));
    room.onMessage(ServerMessage.BattleEvents, (m: ServerMessagePayloads['battleEvents']) =>
      this.source.pushEvents(m.events satisfies BattleEvent[]),
    );
    room.onMessage(ServerMessage.BattleResult, (r: BattleResult) => this.source.pushResult(r));
    room.onMessage(ServerMessage.Error, (e: ServerMessagePayloads['error']) => this.onError(e));
    // Henüz kullanılmayan mesajlar uyarı üretmesin.
    room.onMessage(ServerMessage.OpponentPlacements, () => undefined);
    room.onLeave((code: number) => this.onLeave(code));
    const initial = room.state as RoomState | undefined;
    if (initial?.phase) this.onState(initial);
  }

  /** Oda kodu (oda kimliği). */
  get code(): string {
    return this.room.roomId;
  }

  /** Oyuncuya gösterilecek kısa uyarılar (ör. geçersiz yerleşim); sahne başına bir dinleyici. */
  onNotice(listener: ((text: string) => void) | undefined): void {
    this.noticeListener = listener;
  }

  sendPlacements(placements: readonly Placement[]): void {
    const payload: ClientMessagePayloads['place'] = { placements: [...placements] };
    this.send(ClientMessage.Place, payload);
  }

  /** Son yerleşim, ardından hazır. */
  sendReady(placements: readonly Placement[]): void {
    this.sendPlacements(placements);
    const payload: ClientMessagePayloads['ready'] = {};
    this.send(ClientMessage.Ready, payload);
  }

  leave(): void {
    if (this.left) return;
    this.left = true;
    this.source.stop();
    if (active === this) active = null;
    void this.room.leave().catch(() => undefined);
  }

  /** Sunucu hatası oyunu bozmaz: tanınanlar kısa uyarı, diğerleri yalnızca konsola. */
  private onError({ code, message }: ServerMessagePayloads['error']): void {
    if (isAbilityRejection(code)) this.source.rejectAbility();
    const notice = serverErrorNotice(code);
    if (notice) this.noticeListener?.(notice);
    else if (code !== 'alreadyReady') console.warn(`Sunucu hatası: ${code}: ${message}`);
  }

  private send(type: string, payload: unknown): void {
    if (!this.left) this.room.send(type, payload);
  }

  private onState(state: RoomState): void {
    if (this.left) return;
    const live = state.phase !== this.phase;
    this.clock.observe(state.phase, state.phaseEndsAt, Date.now(), live);
    this.syncSession(state);
    this.pushBattleFrame(state);
    if (live) {
      this.phase = state.phase;
      const target = sceneForPhase(state.phase, this.activeSceneKey());
      if (target) this.startScene(target);
    }
  }

  /** Takım, rakip kadrosu ve cihaz saatine çevrilmiş aşama bitişi. */
  private syncSession(state: RoomState): void {
    const me = state.players.get(this.room.sessionId);
    const opponent = [...state.players.values()].find((p) => p.sessionId !== this.room.sessionId);
    updateSession({
      phaseEndsAt: this.clock.localEndsAt(state.phaseEndsAt),
      ...(me ? { team: me.team } : {}),
      ...(opponent ? { opponentSquad: [...opponent.squad] } : {}),
    });
  }

  private pushBattleFrame(state: RoomState): void {
    if (state.battleTick <= this.lastTick || state.units.size === 0) return;
    this.lastTick = state.battleTick;
    this.source.pushFrame(stateToFrame(state.battleTick, state.units.values()));
  }

  private onLeave(code: number): void {
    if (this.left) return;
    this.left = true;
    this.source.stop();
    if (active === this) active = null;
    // Sonuç ekranındaysa kopma önemsiz; Menü'ye dönüşte zaten çıkılır.
    if (code === CloseCode.CONSENTED || this.activeSceneKey() === SceneKey.Result) return;
    this.startScene(SceneKey.Error, { message: NET_ERROR_TEXT.disconnected });
  }

  private activeSceneKey(): string | undefined {
    return this.game.scene.getScenes(true)[0]?.scene.key;
  }

  private startScene(key: SceneKey, data?: object): void {
    const current = this.game.scene.getScenes(true)[0];
    if (current) current.scene.start(key, data);
    else this.game.scene.start(key, data);
  }
}
