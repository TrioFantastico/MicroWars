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
import { setConnectionStatus } from '../flow/connectionStatus';
import { battleResultAction, resumeSceneForPhase, sceneForPhase } from '../flow/onlinePhase';
import { getSession, resetSession, SceneKey, updateSession } from '../flow/session';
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
import {
  clearResume,
  loadMemory,
  loadToken,
  resumeKeys,
  saveMemory,
  saveToken,
  type MatchMemory,
} from './resumeStore';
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

/** Odadan çıkar (Menü'ye dönerken); dönüş bilgisi silinir. */
export function leaveMatch(): void {
  active?.leave();
  forgetResume();
}

/** Sekmeye özel dönüş bilgisi: sayfa yenilenince kalır, sekme kapanınca gider. */
function resumeStore() {
  const storage = typeof sessionStorage === 'undefined' ? null : sessionStorage;
  const search = typeof location === 'undefined' ? '' : location.search;
  return { storage, keys: resumeKeys(search, import.meta.env.DEV) };
}

function forgetResume(): void {
  const { storage, keys } = resumeStore();
  clearResume(storage, keys);
}

/** Sayfa açılırken dönülecek maç var mı (yeniden bağlanma token'ı saklı). */
export function hasResumeToken(): boolean {
  const { storage, keys } = resumeStore();
  return loadToken(storage, keys) !== null;
}

/**
 * Sayfa yenilendikten sonra saklı token ile maça döner (sunucu koltuğu 30 sn tutar).
 * Olmazsa dönüş bilgisi silinir ve NetError fırlar; çağıran sessizce Menü'ye geçer.
 */
export async function resumeMatch(game: Phaser.Game): Promise<OnlineMatch> {
  const { storage, keys } = resumeStore();
  const token = loadToken(storage, keys);
  try {
    if (!token) throw new Error('token yok');
    const room = await new Client(serverEndpoints(SERVER_URL).ws).reconnect(token);
    // Kadro, takım ve sayaç ilk durumdan gelir; intent yalnızca online olduğunu belirtir.
    resetSession({ kind: 'create' });
    active = new OnlineMatch(game, room, true);
    return active;
  } catch {
    clearResume(storage, keys);
    throw new NetError('disconnected');
  }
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
 * ServerSource'a aktarır. Kopunca SDK kendiliğinden yeniden bağlanır (bu sırada bant gösterilir);
 * olmazsa hata ekranı. Yeniden bağlanma token'ı her bağlanmada sessionStorage'a yazılır.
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
  /** battleResult görüldü: tekrarı yok sayılır, maç bitti sayılır (dönüş bilgisi silinir). */
  private resultSeen = false;
  /** Sonraki durum aşama değişimini canlı göstermez (dönüşten sonra); saat farkı ölçülmez. */
  private holdClock: boolean;
  private ownReady = false;
  private memory: MatchMemory;

  /** resumed: sayfa yenilendikten sonra token ile dönüldü; ilk sahne resumeSceneForPhase'den. */
  constructor(
    private readonly game: Phaser.Game,
    private readonly room: Room,
    private readonly resumed = false,
  ) {
    this.holdClock = resumed;
    const { storage, keys } = resumeStore();
    this.memory = loadMemory(storage, keys, room.roomId);
    this.storeToken();
    room.reconnection.enabled = true;
    room.onDrop(() => setConnectionStatus({ reconnecting: true }));
    room.onReconnect(() => {
      setConnectionStatus({ reconnecting: false });
      this.holdClock = true;
      this.storeToken();
    });
    room.onStateChange((state: RoomState) => this.onState(state));
    room.onMessage(ServerMessage.BattleEvents, (m: ServerMessagePayloads['battleEvents']) =>
      this.source.pushEvents(m.events satisfies BattleEvent[]),
    );
    room.onMessage(ServerMessage.BattleResult, (r: BattleResult) => this.onBattleResult(r));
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

  /** Hazır dedik mi (sunucu durumundan; dönüşte Yerleşim kilitli açılır). */
  get ready(): boolean {
    return this.ownReady;
  }

  /** Bu odada son gönderilen yerleşim (dönüşte taslak buradan kurulur). */
  get savedPlacements(): readonly Placement[] {
    return this.memory.placements;
  }

  /** Bu odada görülen kendi meteor kullanımı (dönüşte hak geri gelmesin). */
  get abilityUsed(): number {
    return this.memory.abilityUsed;
  }

  recordAbilityUsed(used: number): void {
    if (used > this.memory.abilityUsed) this.remember({ abilityUsed: used });
  }

  sendPlacements(placements: readonly Placement[]): void {
    this.remember({ placements: [...placements] });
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
    forgetResume();
    setConnectionStatus({ reconnecting: false, opponentAway: false });
    void this.room.leave().catch(() => undefined);
  }

  private remember(patch: Partial<MatchMemory>): void {
    this.memory = { ...this.memory, ...patch };
    if (this.resultSeen) return;
    const { storage, keys } = resumeStore();
    saveMemory(storage, keys, this.memory);
  }

  /** Maç bitince (battleResult) yazılmaz: dönülecek maç kalmadı. */
  private storeToken(): void {
    if (this.resultSeen || this.left) return;
    const { storage, keys } = resumeStore();
    saveToken(storage, keys, this.room.reconnectionToken);
  }

  /** İlki Savaş sahnesine (o bitirir) veya doğrudan Sonuç'a; dönüşte tekrar gelirse yok sayılır. */
  private onBattleResult(result: BattleResult): void {
    if (this.left) return;
    const action = battleResultAction(this.resultSeen, this.activeSceneKey());
    this.resultSeen = true;
    forgetResume();
    setConnectionStatus({ opponentAway: false });
    if (action === 'toBattle') this.source.pushResult(result);
    else if (action === 'openResult') {
      updateSession({ battleResult: result });
      this.startScene(SceneKey.Result);
    }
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
    // Dönüşte görülen aşama değişimi az önce olmamış olabilir: saat farkı ölçülmez.
    this.clock.observe(state.phase, state.phaseEndsAt, Date.now(), live && !this.holdClock);
    this.holdClock = false;
    this.syncSession(state);
    this.pushBattleFrame(state);
    if (live) {
      const first = this.phase === undefined;
      this.phase = state.phase;
      const target =
        first && this.resumed
          ? resumeSceneForPhase(state.phase)
          : sceneForPhase(state.phase, this.activeSceneKey());
      if (target)
        this.startScene(target, target === SceneKey.Lobby ? { resumed: true } : undefined);
    }
  }

  /** Takım, kadrolar, hazır durumu ve cihaz saatine çevrilmiş aşama bitişi; rakip koptu mu. */
  private syncSession(state: RoomState): void {
    const me = state.players.get(this.room.sessionId);
    const opponent = [...state.players.values()].find((p) => p.sessionId !== this.room.sessionId);
    this.ownReady = me?.ready ?? false;
    updateSession({
      phaseEndsAt: this.clock.localEndsAt(state.phaseEndsAt),
      ...(me ? { team: me.team, squad: [...me.squad] } : {}),
      ...(opponent ? { opponentSquad: [...opponent.squad] } : {}),
    });
    setConnectionStatus({ opponentAway: !this.resultSeen && opponent?.connected === false });
  }

  private pushBattleFrame(state: RoomState): void {
    if (state.battleTick <= this.lastTick || state.units.size === 0) return;
    this.lastTick = state.battleTick;
    this.source.pushFrame(stateToFrame(state.battleTick, state.units.values()));
  }

  /** Bilerek çıkıldı veya yeniden bağlanma olmadı: dönülecek maç kalmadı. */
  private onLeave(code: number): void {
    if (this.left) return;
    this.left = true;
    this.source.stop();
    if (active === this) active = null;
    forgetResume();
    setConnectionStatus({ reconnecting: false, opponentAway: false });
    // Sonuç ekranındaysa kopma önemsiz; Menü'ye dönüşte zaten çıkılır.
    if (code === CloseCode.CONSENTED || this.activeSceneKey() === SceneKey.Result) return;
    this.startScene(SceneKey.Error, { message: NET_ERROR_TEXT.disconnected });
  }

  /** Bağlantı bandı (StatusScene) hep açık; asıl sahne odur dışındaki ilk etkin sahne. */
  private currentScene(): Phaser.Scene | undefined {
    return this.game.scene.getScenes(true).find((s) => s.scene.key !== SceneKey.Status);
  }

  private activeSceneKey(): string | undefined {
    return this.currentScene()?.scene.key;
  }

  private startScene(key: SceneKey, data?: object): void {
    const current = this.currentScene();
    if (current) current.scene.start(key, data);
    else this.game.scene.start(key, data);
  }
}
