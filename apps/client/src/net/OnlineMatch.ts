import type Phaser from 'phaser';
import { Client, CloseCode, type Room } from '@colyseus/sdk';
import {
  ClientMessage,
  ROOM_NAME,
  ServerMessage,
  type BattleEvent,
  type BattleResult,
  type ChampionId,
  type ClientMessagePayloads,
  type Command,
  type CreateRoomOptions,
  type MatchPhase,
  type MatchReport,
  type Placement,
  type PlayerStateShape,
  type RaidInput,
  type ServerMessagePayloads,
  type Team,
  type TransitionResult,
  type UnitStateShape,
} from '@microwars/shared';
import { ServerSource } from '../battle/ServerSource';
import { setConnectionStatus } from '../flow/connectionStatus';
import { showRaidNotice } from '../flow/raidNotice';
import {
  battleResultAction,
  resumeSceneForPhase,
  sceneForPhase,
  type MatchRole,
  type SceneTarget,
} from '../flow/onlinePhase';
import {
  getSession,
  resetSession,
  SceneKey,
  updateSession,
  type MatchIntent,
} from '../flow/session';
import { defenderNoticeText } from '../raid/report';
import { guestLogin } from './auth';
import { ServerClock } from './clock';
import { getDeviceId } from './device';
import {
  classifyJoinError,
  isRateLimited,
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
import { buildRaidSubmit, canPlayRaid, canRetrySubmit } from './raidSubmit';
import { SERVER_URL, serverEndpoints, type ServerEndpoints } from './serverUrl';
import { stateToFrame } from './stateFrame';

/** Şemadan çözülen oda durumu (salt okunur); MapSchema/ArraySchema yinelenebilir. */
interface RoomState {
  code: string;
  phase: MatchPhase;
  phaseEndsAt: number;
  battleTick: number;
  winner: Team | -1;
  players: { get(key: string): PlayerView | undefined; values(): Iterable<PlayerView> };
  units: { size: number; values(): Iterable<UnitStateShape> };
}
type PlayerView = Omit<PlayerStateShape, 'squad'> & { squad: Iterable<ChampionId> };

export class NetError extends Error {
  constructor(readonly kind: NetErrorKind) {
    super(NET_ERROR_TEXT[kind]);
  }
}

/** Sunucudaki MatchRoom.QUICK_MODE ile aynı: hızlı odalar yalnız birbirine eşleşir. */
const QUICK_MODE = 'quick';

let active: OnlineMatch | null = null;
let connectAttempt = 0;

/** Açık online maç (yoksa null). */
export function currentMatch(): OnlineMatch | null {
  return active;
}

/** Odadan çıkar (Menü'ye dönerken); dönüş bilgisi silinir. */
export function leaveMatch(): void {
  connectAttempt++;
  active?.leave();
  forgetResume();
}

/**
 * Menü'ye dönüşte çağrılır: arkaya alınmış maç (bekleme ekranında Geç) açık kalır, dönüş bilgisi
 * korunur; değilse odadan çıkılır.
 */
export function leaveMatchUnlessBackground(): void {
  if (active?.inBackground) return;
  leaveMatch();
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
    // Kadro, takım ve sayaç ilk durumdan gelir; intent yalnızca bekleme ekranını belirler.
    const { quick } = loadMemory(storage, keys, room.roomId);
    resetSession({ kind: quick ? 'quick' : 'create' });
    active = new OnlineMatch(game, room, true);
    return active;
  } catch {
    clearResume(storage, keys);
    throw new NetError('disconnected');
  }
}

/**
 * Misafir girişi + oda açma/katılma/hızlı eşleşme. Hata NetError olarak fırlar.
 * İptal edilen deneme null döner. Token yalnızca oda seçeneklerinde gider.
 */
export async function connectMatch(game: Phaser.Game): Promise<OnlineMatch | null> {
  leaveMatch();
  const attempt = ++connectAttempt;
  const session = getSession();
  let endpoints: ServerEndpoints;
  let token: string;
  try {
    endpoints = serverEndpoints(SERVER_URL);
    ({ token } = await guestLogin(endpoints.http, getDeviceId()));
  } catch (error) {
    if (attempt !== connectAttempt) return null;
    throw new NetError(isRateLimited(error) ? 'rateLimited' : 'unreachable');
  }
  if (attempt !== connectAttempt) return null;
  const options: CreateRoomOptions = { token, squad: [...session.squad] };
  const client = new Client(endpoints.ws);
  const { intent } = session;
  let room: Room;
  try {
    if (intent.kind === 'join') room = await client.joinById(intent.code, options);
    else if (intent.kind === 'quick')
      room = await client.joinOrCreate(ROOM_NAME, { ...options, mode: QUICK_MODE });
    else room = await client.create(ROOM_NAME, options);
  } catch (error) {
    if (attempt !== connectAttempt) return null;
    throw new NetError(classifyJoinError(error));
  }
  if (attempt !== connectAttempt) {
    void room.leave().catch(() => undefined);
    return null;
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
  /** battleResult görüldü: tekrarı yok sayılır. */
  private battleSeen = false;
  /** report görüldü: maç bitti sayılır (dönüş bilgisi silinir, artık yazılmaz). */
  private reportSeen = false;
  private winner: Team | -1 = -1;
  /** Çalışan/bitmiş baskının girdisi (JSON): aynı raidStart tekrar gelirse baskın baştan açılmaz. */
  private raidKey: string | null = null;
  /** Yollanan raidSubmit; invalidRaidCommands'ta süre varsa bir kez yeniden denenir. */
  private submitted: { payload: ClientMessagePayloads['raidSubmit']; retriesLeft: number } | null =
    null;
  /** Sonraki durum aşama değişimini canlı göstermez (dönüşten sonra); saat farkı ölçülmez. */
  private holdClock: boolean;
  /**
   * İlk durumdan önce gelen raidStart veya report (son gelen geçerli). Gecikmeli ağda dönüşte
   * olur; beklemezse ilk durumun sahnesi (resumeSceneForPhase) açılan ekranı kapatır.
   */
  private early: (() => void) | null = null;
  /** Son istenen sahne; henüz açılmamış olabilir (startScene). */
  private requested: SceneKey | null = null;
  private ownReady = false;
  private memory: MatchMemory;
  /**
   * Arkada (bekleme ekranında Geç): sahne ve oturum değiştirilmez, bant gösterilmez; yalnızca
   * rapor gelince bildirim çıkar. Maçın oturum bilgisi Geç anında saklanır.
   */
  private background: { team: Team; intent: MatchIntent; arenaId: string } | null = null;

  /** resumed: sayfa yenilendikten sonra token ile dönüldü; ilk sahne resumeSceneForPhase'den. */
  constructor(
    private readonly game: Phaser.Game,
    private readonly room: Room,
    private readonly resumed = false,
  ) {
    this.holdClock = resumed;
    const { storage, keys } = resumeStore();
    this.memory = loadMemory(storage, keys, room.roomId);
    if (!resumed && getSession().intent.kind === 'quick') this.remember({ quick: true });
    this.storeToken();
    room.reconnection.enabled = true;
    room.onDrop(() => {
      if (!this.background) setConnectionStatus({ reconnecting: true });
    });
    room.onReconnect(() => {
      if (!this.background) setConnectionStatus({ reconnecting: false });
      this.holdClock = true;
      this.storeToken();
    });
    room.onStateChange((state: RoomState) => this.onState(state));
    room.onMessage(ServerMessage.BattleEvents, (m: ServerMessagePayloads['battleEvents']) =>
      this.source.pushEvents(m.events satisfies BattleEvent[]),
    );
    room.onMessage(ServerMessage.BattleResult, (r: BattleResult) => this.onBattleResult(r));
    room.onMessage(ServerMessage.Transition, (t: TransitionResult) => this.onTransition(t));
    room.onMessage(ServerMessage.RaidStart, (input: RaidInput) => this.onRaidStart(input));
    room.onMessage(ServerMessage.Report, (r: MatchReport) => this.onReport(r));
    room.onMessage(ServerMessage.Error, (e: ServerMessagePayloads['error']) => this.onError(e));
    // Henüz kullanılmayan mesajlar uyarı üretmesin.
    room.onMessage(ServerMessage.OpponentPlacements, () => undefined);
    room.onLeave((code: number) => this.onLeave(code));
    const initial = room.state as RoomState | undefined;
    if (initial?.phase) this.onState(initial);
  }

  /** Bekleme ekranında Geç ile arkaya alındı mı. */
  get inBackground(): boolean {
    return this.background !== null;
  }

  /**
   * Bekleme ekranında Geç: oda bağlantısı ve yeniden bağlanma anahtarı korunur; bundan sonra
   * sahne değişmez, rapor gelince üstte bildirim çıkar. Çağıran Menü'ye geçer.
   */
  sendToBackground(): void {
    if (this.left || this.background) return;
    const { team, intent, arenaId } = getSession();
    this.background = { team, intent, arenaId };
    setConnectionStatus({ reconnecting: false, opponentAway: false });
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

  /** Geçişte kazananın kararı. */
  sendRaidDecision(raid: boolean): void {
    const payload: ClientMessagePayloads['raidDecision'] = { raid };
    this.send(ClientMessage.RaidDecision, payload);
  }

  /** Baskın bitti: motorun kabul ettiği komutlar bir kez (sonuç yollanmaz). */
  submitRaid(commands: readonly Command[]): void {
    if (this.submitted) return;
    const payload = buildRaidSubmit(commands);
    this.submitted = { payload, retriesLeft: 1 };
    this.send(ClientMessage.RaidSubmit, payload);
  }

  showWaitingForReport(): void {
    if (this.left || this.reportSeen || this.background) return;
    this.startScene({ key: SceneKey.Waiting, data: { reason: 'report' } });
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
    if (this.reportSeen) return;
    const { storage, keys } = resumeStore();
    saveMemory(storage, keys, this.memory);
  }

  /** Maç bitince (report) yazılmaz: dönülecek maç kalmadı. */
  private storeToken(): void {
    if (this.reportSeen || this.left) return;
    const { storage, keys } = resumeStore();
    saveToken(storage, keys, this.room.reconnectionToken);
  }

  /** İlki Savaş sahnesine (o bitirir, geçişe kendisi geçer); başka sahnedeyse saklanır. */
  private onBattleResult(result: BattleResult): void {
    if (this.left || this.background) return;
    const action = battleResultAction(this.battleSeen, this.activeSceneKey());
    this.battleSeen = true;
    if (action === 'toBattle') this.source.pushResult(result);
    else if (action === 'store') updateSession({ battleResult: result });
  }

  /** Geçiş sonucu (iki oyuncuya da gelir); Geçiş ekranı açıksa onu doldurur. */
  private onTransition(result: TransitionResult): void {
    if (this.left || this.background) return;
    updateSession({ transitionResult: result, raidResult: undefined });
    if (this.activeSceneKey() === SceneKey.Transition)
      this.startScene({ key: SceneKey.Transition });
  }

  /**
   * Baskın girdisi (yalnız saldırana). Değiştirilmeden motora verilir. Sunucu her yeniden
   * bağlanmada yineler: aynı girdiyle baskın sürüyor veya gönderildiyse yok sayılır. Baskını
   * oynamamış sayfaya (yenileme) az süre kaldıysa boş komut gider: sunucu baskını normal yoldan
   * kapatıp raporu yollar.
   */
  private onRaidStart(input: RaidInput): void {
    if (this.left || this.reportSeen || this.background) return;
    if (this.phase === undefined) {
      this.early = () => this.onRaidStart(input);
      return;
    }
    const key = JSON.stringify(input);
    if (this.submitted || key === this.raidKey) return;
    this.raidKey = key;
    if (!canPlayRaid(Date.now(), getSession().phaseEndsAt)) {
      this.submitRaid([]);
      this.showWaitingForReport();
      return;
    }
    updateSession({ raidInput: input });
    this.startScene({ key: SceneKey.Raid, data: {} });
  }

  /** Maç raporu: dönüş bilgisi artık silinir; rapor ekranı açılır (açıksa yenilenir). */
  private onReport(report: MatchReport): void {
    if (this.left) return;
    if (this.phase === undefined) {
      this.early = () => this.onReport(report);
      return;
    }
    this.reportSeen = true;
    forgetResume();
    if (this.background) {
      // Arkadayken: bildirim; maç bitti, oda kapatılır.
      showRaidNotice({ text: defenderNoticeText(report), report, ...this.background });
      this.leave();
      return;
    }
    setConnectionStatus({ opponentAway: false });
    updateSession({ report });
    this.startScene({ key: SceneKey.Result });
  }

  /** Sunucu hatası oyunu bozmaz: tanınanlar kısa uyarı, diğerleri yalnızca konsola. */
  private onError({ code, message }: ServerMessagePayloads['error']): void {
    if (this.left) return;
    if (code === 'noOpponent') {
      // Hızlı maçta süre doldu; sunucu odayı kapatıyor.
      this.leave();
      this.startScene({ key: SceneKey.Error, data: { message: NET_ERROR_TEXT.noOpponent } });
      return;
    }
    if (code === 'invalidRaidCommands') this.retrySubmit();
    if (isAbilityRejection(code)) this.source.rejectAbility();
    const notice = serverErrorNotice(code);
    if (notice) this.noticeListener?.(notice);
    else if (code !== 'alreadyReady') console.warn(`Sunucu hatası: ${code}: ${message}`);
  }

  private retrySubmit(): void {
    const submitted = this.submitted;
    const endsAt = getSession().phaseEndsAt;
    if (!submitted || endsAt === undefined) return;
    if (!canRetrySubmit(Date.now(), endsAt, submitted.retriesLeft)) return;
    submitted.retriesLeft -= 1;
    this.send(ClientMessage.RaidSubmit, submitted.payload);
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
    this.winner = state.winner;
    if (this.background) {
      this.phase = state.phase;
      return;
    }
    this.syncSession(state);
    this.pushBattleFrame(state);
    if (live) {
      const first = this.phase === undefined;
      this.phase = state.phase;
      const role = this.role();
      const target =
        first && this.resumed
          ? resumeSceneForPhase(state.phase, role)
          : sceneForPhase(state.phase, this.activeSceneKey(), role);
      if (target) {
        this.startScene(
          target.key === SceneKey.Lobby ? { ...target, data: { resumed: true } } : target,
        );
      }
    }
    const early = this.early;
    this.early = null;
    early?.();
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
    setConnectionStatus({ opponentAway: !this.reportSeen && opponent?.connected === false });
  }

  /** Savaştan sonra kazanan mı (durumdaki winner; savaş bitmeden null). */
  private role(): MatchRole {
    if (this.winner === -1) return null;
    return this.winner === getSession().team ? 'winner' : 'loser';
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
    // Arkadaysa veya Sonuç ekranındaysa kopma önemsiz; Menü'ye dönüşte zaten çıkılır.
    if (this.background) return;
    if (code === CloseCode.CONSENTED || this.activeSceneKey() === SceneKey.Result) return;
    this.startScene({ key: SceneKey.Error, data: { message: NET_ERROR_TEXT.disconnected } });
  }

  /** Bağlantı bandı (StatusScene) hep açık; asıl sahne odur dışındaki ilk etkin sahne. */
  private currentScene(): Phaser.Scene | undefined {
    return this.game.scene.getScenes(true).find((s) => s.scene.key !== SceneKey.Status);
  }

  private activeSceneKey(): string | undefined {
    return this.currentScene()?.scene.key;
  }

  /**
   * Phaser sahne değişimini sonraki karede işler. Aynı karede ikinci istek gelirse (aşama 'raid',
   * hemen ardından raidStart) ilk istenen sahne de kapatılır; yoksa ikisi birlikte açık kalır.
   */
  private startScene({ key, data }: SceneTarget | { key: SceneKey; data?: object }): void {
    const current = this.currentScene();
    const previous = this.requested;
    this.requested = key;
    if (!current) {
      this.game.scene.start(key, data);
      return;
    }
    if (previous && previous !== key) current.scene.stop(previous);
    current.scene.start(key, data);
  }
}
