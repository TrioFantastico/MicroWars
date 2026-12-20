import { randomInt } from 'node:crypto';
import { CloseCode, ErrorCode, matchMaker, Room, ServerError, type Client } from '@colyseus/core';
import {
  ClientMessage,
  defaultPlacements,
  ROOM_CODE_LENGTH,
  ServerMessage,
  STATE_PATCH_HZ,
  TICKS_PER_SECOND,
  type Balance,
  type BattleResult,
  type MatchPhase,
  type MatchReport,
  type Placement,
  type PlayerSetup,
  type Resources,
  type ServerMessagePayloads,
  type SimFrame,
  type SquadSlot,
  type Team,
  type TransitionResult,
} from '@microwars/shared';
import { transition, validatePlacements, validateSquad } from '@microwars/sim';
import { verifyToken } from '../auth/token.js';
import { config } from '../config.js';
import { MAX_SEED, type MatchStore } from '../db/matches.js';
import type { PlayerStore } from '../db/players.js';
import { battleRewards, NO_RESOURCES } from '../economy.js';
import { createEngine } from '../engine.js';
import { BattleRunner } from './BattleRunner.js';
import { createInitialState, PlayerState, UnitState, type MatchState } from './MatchState.js';
import { nextPhase, phaseDurationMs } from './phases.js';

const MAX_PLAYERS = 2;
/** Kopan oyuncunun koltuğu bu kadar saniye tutulur. */
const RECONNECT_SECONDS = 30;

export interface MatchRoomDeps {
  players: Pick<PlayerStore, 'getProfile'>;
  matches: MatchStore;
  balance: Balance;
  /** Testler için; varsayılan RECONNECT_SECONDS. */
  reconnectSeconds?: number;
}

/** onAuth sonucu: doğrulanmış oyuncu ve seviyeleri kayıttan doldurulmuş kadro. */
interface PlayerAuth {
  playerId: string;
  squad: SquadSlot[];
}

/** Maçta bir kez yollanan mesajlar; kopuk oyuncu için dönene kadar saklanır. */
type OneTimeMessage = {
  [T in 'battleResult' | 'transition' | 'report']: { type: T; payload: ServerMessagePayloads[T] };
}['battleResult' | 'transition' | 'report'];

/** Oyuncunun istemcilere açılmayan verisi. */
interface Combatant extends PlayerAuth {
  team: Team;
  placements: Placement[];
  /** Kopukken kaçırdığı tek seferlik mesajlar, yollanma sırasıyla; dönünce yollanır. */
  missed: OneTimeMessage[];
  /** room.leave() ile çıktı: savaş bitmeden çıktıysa ödül almaz. */
  left: boolean;
}

/** Boşta olan 6 haneli oda kodu; ilk hane 0 olmaz. */
async function generateRoomCode(): Promise<string> {
  const min = 10 ** (ROOM_CODE_LENGTH - 1);
  for (;;) {
    const code = String(randomInt(min, min * 10));
    if (!(await matchMaker.driver.has(code))) return code;
  }
}

/**
 * 1v1 oda. Oda kimliği oda kodudur: biri create ile açar, diğeri joinById(kod) ile katılır.
 * Kuralları sim doğrular; oda yalnızca aşamaları ve mesajları yönetir.
 */
export function createMatchRoom({
  players,
  matches,
  balance,
  reconnectSeconds = RECONNECT_SECONDS,
}: MatchRoomDeps): typeof Room<{ state: MatchState }> {
  // MVP'de tek arena var.
  const arenaId = Object.keys(balance.arenas)[0]!;

  return class MatchRoom extends Room<{ state: MatchState }> {
    override maxClients = MAX_PLAYERS;

    creatorId: string | undefined;
    /** sessionId -> oyuncu. */
    readonly combatants = new Map<string, Combatant>();
    phaseTimer: { clear(): void } | undefined;
    /** Yalnızca savaş sırasında dolu. */
    battle: { runner: BattleRunner; seed: number } | undefined;
    /** Son olaylardan sonra yollanacak savaş sonucu. */
    pendingResult: BattleResult | undefined;
    /** Maç kaydı; takım sırasına göre gerçekten dağıtılan ödüllerle çözülür. */
    saving: Promise<readonly [Resources, Resources]> | undefined;
    battleResult: BattleResult | undefined;
    /** Kazananın geçişten çıkan birlikleri: baskının kadrosu. */
    transitionResult: TransitionResult | undefined;

    /** Oda açılmadan ve koltuk ayrılmadan önce çalışır; hem create hem joinById için. */
    static override async onAuth(_token: string, options: unknown): Promise<PlayerAuth> {
      const { token, squad } = (options ?? {}) as { token?: unknown; squad?: unknown };
      const session = verifyToken(token);
      const profile = session && (await players.getProfile(session.playerId));
      if (!profile) {
        throw new ServerError(ErrorCode.AUTH_FAILED, 'Oturum geçersiz, yeniden giriş yap');
      }
      const result = validateSquad(squad, balance);
      if (!result.ok) {
        throw new ServerError(ErrorCode.APPLICATION_ERROR, `Geçersiz kadro: ${result.error}`);
      }
      const levels = new Map(profile.champions.map((c) => [c.championId, c.level]));
      const locked = result.value.find((championId) => !levels.has(championId));
      if (config.enforceChampionLocks && locked !== undefined) {
        throw new ServerError(
          ErrorCode.APPLICATION_ERROR,
          `Geçersiz kadro: şampiyon kilitli: ${locked}`,
        );
      }
      return {
        playerId: profile.id,
        squad: result.value.map((championId) => ({
          championId,
          level: levels.get(championId) ?? 1,
        })),
      };
    }

    override async onCreate(options: { token?: unknown }): Promise<void> {
      this.state = createInitialState();
      this.patchRate = 1000 / STATE_PATCH_HZ;
      this.creatorId = verifyToken(options.token)?.playerId;
      this.roomId = await generateRoomCode();
      this.state.code = this.roomId;
      // Kodsuz eşleştirmeye (join, joinOrCreate) kapalı; joinById çalışır.
      await this.setPrivate(true);

      this.onMessage(ClientMessage.Place, (client, message: unknown) =>
        this.handlePlace(client, message),
      );
      this.onMessage(ClientMessage.Ready, (client) => this.handleReady(client));
      this.onMessage(ClientMessage.Ability, (client, message: unknown) =>
        this.handleAbility(client, message),
      );
      this.onMessage(ClientMessage.RaidDecision, (client, message: unknown) =>
        this.handleRaidDecision(client, message),
      );
      this.onMessage('*', (client, type) =>
        this.sendError(client, 'unsupportedMessage', `Desteklenmeyen mesaj: ${String(type)}`),
      );
      // Oda boyunca açık kalır: Colyseus'ta döngü durdurulursa oda saati (aşama süreleri) de durur.
      this.setFixedTimestep(() => this.stepBattle(), TICKS_PER_SECOND);
    }

    override onJoin(client: Client, _options: unknown, auth: PlayerAuth): void {
      // Geliştirmede iki sekmeyle test edilebilsin diye yalnızca yayında engellenir.
      const alreadySeated = [...this.combatants.values()].some((c) => c.playerId === auth.playerId);
      if (config.isProduction && alreadySeated) {
        throw new ServerError(ErrorCode.APPLICATION_ERROR, 'Kendi odana ikinci kez katılamazsın');
      }
      const team = this.assignTeam(auth.playerId);
      this.combatants.set(client.sessionId, {
        ...auth,
        team,
        placements: [],
        missed: [],
        left: false,
      });

      const player = new PlayerState();
      player.sessionId = client.sessionId;
      player.team = team;
      player.squad.push(...auth.squad.map((slot) => slot.championId));
      this.state.players.set(client.sessionId, player);

      if (this.state.players.size === MAX_PLAYERS) {
        // Biri ayrılınca otomatik açılmasın diye kilitlenir: maça sonradan girilemez.
        void this.lock();
        this.enterPhase('intro');
      }
    }

    /** Bağlantı koptu: koltuk bir süre tutulur, maç beklemeden sürer. Süre dolarsa onLeave çalışır. */
    override onDrop(client: Client): void {
      this.markDisconnected(client);
      this.allowReconnection(client, reconnectSeconds).catch(() => undefined);
    }

    /** Güncel durumu Colyseus yollar; kaçırılan battleEvents tekrarlanmaz. */
    override onReconnect(client: Client): void {
      const player = this.state.players.get(client.sessionId);
      if (player) player.connected = true;
      const combatant = this.combatants.get(client.sessionId);
      for (const { type, payload } of combatant?.missed.splice(0) ?? []) client.send(type, payload);
    }

    /** Oyuncu kendi isteğiyle çıktı veya yeniden bağlanma süresi doldu. */
    override onLeave(client: Client, code?: number): void {
      if (this.state.phase === 'waiting') {
        this.state.players.delete(client.sessionId);
        this.combatants.delete(client.sessionId);
        return;
      }
      // Maç başladıysa oyuncu yerinde kalır ve maç sürer.
      const combatant = this.combatants.get(client.sessionId);
      if (combatant && code === CloseCode.CONSENTED) combatant.left = true;
      this.markDisconnected(client);
    }

    markDisconnected(client: Client): void {
      const player = this.state.players.get(client.sessionId);
      if (player) player.connected = false;
      this.finishIfAbandoned();
    }

    override async onDispose(): Promise<void> {
      await this.saving;
    }

    /** Her yayından önce: olaylar ve sonuç, ait oldukları durum yamasının hemen ardından gider. */
    override onBeforePatch(): void {
      const events = this.battle?.runner.takeEvents() ?? [];
      if (events.length > 0) {
        this.broadcast(ServerMessage.BattleEvents, { events }, { afterNextPatch: true });
      }
      if (this.pendingResult) {
        this.broadcastOnce({ type: ServerMessage.BattleResult, payload: this.pendingResult });
        if (this.transitionResult) {
          this.broadcastOnce({ type: ServerMessage.Transition, payload: this.transitionResult });
        }
        this.pendingResult = undefined;
        this.battle = undefined;
      }
    }

    /**
     * Herkese yollar, kopuk oyuncunun dönüşüne saklar. client.send kullanılmaz: Colyseus onu aynı
     * yamadaki broadcast'lerden önce iletir, sonuç son battleEvents'in önüne geçerdi.
     */
    broadcastOnce(message: OneTimeMessage): void {
      this.broadcast(message.type, message.payload, { afterNextPatch: true });
      for (const [sessionId, combatant] of this.combatants) {
        if (!this.state.players.get(sessionId)?.connected) combatant.missed.push(message);
      }
    }

    /** Odayı açan takım 0, katılan takım 1; katılan daha önce bağlansa bile. */
    assignTeam(playerId: string): Team {
      const other = [...this.combatants.values()][0];
      if (other) return other.team === 0 ? 1 : 0;
      return playerId === this.creatorId ? 0 : 1;
    }

    enterPhase(phase: MatchPhase): void {
      this.phaseTimer?.clear();
      this.phaseTimer = undefined;
      if (this.state.phase === 'placement') this.revealPlacements();

      const duration = phaseDurationMs(phase, balance);
      this.state.phase = phase;
      this.state.phaseEndsAt = duration === null ? 0 : Date.now() + duration;
      if (phase === 'battle') {
        // Savaşı zamanlayıcı değil motor bitirir.
        this.startBattle();
      } else if (duration !== null) {
        this.phaseTimer = this.clock.setTimeout(() => this.advancePhase(), duration);
      }
      if (phase === 'raid') this.startRaid();
      if (phase === 'result') void this.sendReports();
    }

    advancePhase(): void {
      const next = nextPhase(this.state.phase);
      if (next) this.enterPhase(next);
    }

    startBattle(): void {
      const seed = randomInt(MAX_SEED);
      const [team0, team1] = this.byTeam();
      const setup = ({ squad, placements }: Combatant): PlayerSetup => ({ squad, placements });
      const runner = new BattleRunner(createEngine(balance), {
        seed,
        arenaId,
        players: [setup(team0), setup(team1)],
      });
      this.battle = { runner, seed };
      this.finishIfAbandoned();
    }

    /**
     * RaidEngine gelince burada RaidInput (transitionResult + savunmacının köyü) kurulup
     * raidStart yollanacak. Şimdilik baskın aşaması yalnızca süreyle ilerler.
     */
    startRaid(): void {}

    byTeam(): [Combatant, Combatant] {
      const [first, second] = [...this.combatants.values()];
      if (!first || !second) throw new Error('savaş iki oyuncu ister');
      return first.team === 0 ? [first, second] : [second, first];
    }

    stepBattle(): void {
      this.withBattle(({ runner, seed }) => {
        this.applyFrame(runner.step());
        const result = runner.result();
        if (result) this.finishBattle(result, seed);
      });
    }

    /**
     * Savaşta bağlı oyuncu kalmadıysa motoru beklemeden sonuna kadar çalıştırır, maçı kaydeder ve
     * odayı kapatır. Tek seferde çalışır: en uzun savaş (90 sn) bile yaklaşık bir tick süresi tutar.
     */
    finishIfAbandoned(): void {
      if ([...this.state.players.values()].some((player) => player.connected)) return;
      this.withBattle(({ runner, seed }) => {
        let frame: SimFrame;
        let result: BattleResult | null;
        do {
          frame = runner.step();
          result = runner.result();
        } while (!result);
        this.applyFrame(frame);
        this.finishBattle(result, seed);
        void this.disconnect();
      });
    }

    /** Yalnızca savaş sürerken çalıştırır. */
    withBattle(run: (battle: { runner: BattleRunner; seed: number }) => void): void {
      if (this.state.phase !== 'battle' || !this.battle) return;
      try {
        run(this.battle);
      } catch (error) {
        // Zamanlayıcıda yakalanmayan hata tüm sunucuyu kapatır; yalnızca bu oda kapansın.
        console.error(`Savaş hatası (oda ${this.roomId}):`, error);
        this.battle = undefined;
        void this.disconnect();
      }
    }

    applyFrame(frame: SimFrame): void {
      this.state.battleTick = frame.tick;
      for (const source of frame.units) {
        const key = String(source.id);
        let unit = this.state.units.get(key);
        if (!unit) {
          unit = new UnitState();
          unit.id = source.id;
          unit.team = source.team;
          unit.slot = source.slot;
          unit.championId = source.championId;
          unit.maxHp = source.maxHp;
          this.state.units.set(key, unit);
        }
        unit.x = source.x;
        unit.y = source.y;
        unit.hp = source.hp;
        unit.state = source.state;
      }
    }

    finishBattle(result: BattleResult, seed: number): void {
      this.state.winner = result.winner;
      this.pendingResult = result;
      this.battleResult = result;
      this.transitionResult = transition(result, balance);
      const [team0, team1] = this.byTeam();
      const rewards = battleRewards(result.winner, [team0.left, team1.left], balance);
      this.saving = matches
        .saveMatch({ seed, playerIds: [team0.playerId, team1.playerId], result, rewards })
        .then(
          () => rewards,
          (error: unknown) => {
            console.error(`Maç kaydedilemedi (oda ${this.roomId}):`, error);
            return [NO_RESOURCES, NO_RESOURCES] as const;
          },
        );
      this.advancePhase();
    }

    /** Herkese kendi raporunu yollar. Kaydı bekler: rapor yalnızca gerçekten verilen ödülü gösterir. */
    async sendReports(): Promise<void> {
      const battle = this.battleResult;
      const earned = await this.saving;
      if (!battle || !earned) return;
      for (const [sessionId, combatant] of this.combatants) {
        const report: MatchReport = {
          winner: battle.winner,
          battle,
          raid: null,
          earned: earned[combatant.team],
          defenderLoss: NO_RESOURCES,
          conquestBonus: null,
        };
        const client = this.clients.find((c) => c.sessionId === sessionId);
        if (client && this.state.players.get(sessionId)?.connected) {
          client.send(ServerMessage.Report, report, { afterNextPatch: true });
        } else {
          combatant.missed.push({ type: ServerMessage.Report, payload: report });
        }
      }
    }

    /** Yerleşim bitince herkese rakibinin tam dizilimini yollar (yerleşmeyenler varsayılan sırada). */
    revealPlacements(): void {
      for (const client of this.clients) {
        for (const [sessionId, { squad, team, placements }] of this.combatants) {
          if (sessionId === client.sessionId) continue;
          const defaults = defaultPlacements({ squad, placements, team, arenaId }, balance);
          client.send(ServerMessage.OpponentPlacements, {
            team,
            placements: [...placements, ...defaults],
          });
        }
      }
    }

    /** Her mesaj oyuncunun tüm yerleşimini değiştirir. */
    handlePlace(client: Client, message: unknown): void {
      const combatant = this.placingCombatant(client);
      if (!combatant) return;
      const placements = (message as { placements?: unknown } | null | undefined)?.placements;
      const { squad, team } = combatant;
      const result = validatePlacements(placements, { squad, team, arenaId }, balance);
      if (result.ok) combatant.placements = result.value;
      else this.sendError(client, 'invalidPlacement', `Geçersiz yerleşim: ${result.error}`);
    }

    /** Hazır diyen yerleşimini kilitler; iki oyuncu da hazırsa savaş erken başlar. */
    handleReady(client: Client): void {
      if (!this.placingCombatant(client)) return;
      this.state.players.get(client.sessionId)!.ready = true;
      if ([...this.state.players.values()].every((player) => player.ready)) this.advancePhase();
    }

    /** Yalnızca biçimi denetler; hak sayısı ve arena sınırı motorun kuralıdır. */
    handleAbility(client: Client, message: unknown): void {
      const combatant = this.combatants.get(client.sessionId);
      if (this.state.phase !== 'battle' || !this.battle || !combatant) {
        this.sendError(client, 'wrongPhase', 'Yetenek yalnızca savaşta kullanılabilir');
        return;
      }
      const { abilityId, x, y } = (message ?? {}) as Record<string, unknown>;
      if (
        typeof abilityId !== 'string' ||
        !Object.hasOwn(balance.abilities, abilityId) ||
        typeof x !== 'number' ||
        typeof y !== 'number' ||
        !Number.isFinite(x) ||
        !Number.isFinite(y)
      ) {
        this.sendError(client, 'invalidAbility', 'Geçersiz yetenek komutu');
        return;
      }
      this.battle.runner.queueAbility(combatant.team, { abilityId, x, y });
    }

    /**
     * Kazananın baskın kararı: true baskını hemen başlatır, false doğrudan sonuca geçer.
     * Karar gelmezse geçiş süresi dolunca baskın başlar.
     */
    handleRaidDecision(client: Client, message: unknown): void {
      if (this.state.phase !== 'transition') {
        this.sendError(client, 'wrongPhase', 'Baskın kararı yalnızca geçişte verilebilir');
        return;
      }
      if (this.combatants.get(client.sessionId)?.team !== this.state.winner) {
        this.sendError(client, 'notWinner', 'Baskın kararını yalnızca kazanan verir');
        return;
      }
      const raid = (message as { raid?: unknown } | null | undefined)?.raid;
      if (typeof raid !== 'boolean') {
        this.sendError(client, 'invalidRaidDecision', 'Geçersiz baskın kararı');
        return;
      }
      this.enterPhase(raid ? 'raid' : 'result');
    }

    /** Yerleşim yapabilecek oyuncu; aşama uygun değilse veya hazır dediyse hata yollar. */
    placingCombatant(client: Client): Combatant | undefined {
      if (this.state.phase !== 'placement') {
        this.sendError(client, 'wrongPhase', 'Yalnızca yerleşim aşamasında yapılabilir');
        return undefined;
      }
      if (this.state.players.get(client.sessionId)?.ready) {
        this.sendError(client, 'alreadyReady', 'Hazır dedikten sonra yerleşim değişmez');
        return undefined;
      }
      return this.combatants.get(client.sessionId);
    }

    sendError(client: Client, code: string, message: string): void {
      client.send(ServerMessage.Error, { code, message });
    }
  };
}
