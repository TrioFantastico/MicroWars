import { randomInt } from 'node:crypto';
import { ErrorCode, matchMaker, Room, ServerError, type Client } from '@colyseus/core';
import {
  ClientMessage,
  defaultPlacements,
  ROOM_CODE_LENGTH,
  ServerMessage,
  STATE_PATCH_HZ,
  type Balance,
  type MatchPhase,
  type Placement,
  type SquadSlot,
  type Team,
} from '@microwars/shared';
import { validatePlacements, validateSquad } from '@microwars/sim';
import { verifyToken } from '../auth/token.js';
import type { PlayerStore } from '../db/players.js';
import { createInitialState, PlayerState, type MatchState } from './MatchState.js';
import { nextPhase, phaseDurationMs } from './phases.js';

const MAX_PLAYERS = 2;

export interface MatchRoomDeps {
  players: Pick<PlayerStore, 'getProfile'>;
  balance: Balance;
}

/** onAuth sonucu: doğrulanmış oyuncu ve seviyeleri kayıttan doldurulmuş kadro. */
interface PlayerAuth {
  playerId: string;
  squad: SquadSlot[];
}

/** Oyuncunun istemcilere açılmayan verisi. */
interface Combatant extends PlayerAuth {
  team: Team;
  placements: Placement[];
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
  balance,
}: MatchRoomDeps): typeof Room<{ state: MatchState }> {
  // MVP'de tek arena var.
  const arenaId = Object.keys(balance.arenas)[0]!;

  return class MatchRoom extends Room<{ state: MatchState }> {
    override maxClients = MAX_PLAYERS;

    creatorId: string | undefined;
    /** sessionId -> oyuncu. */
    readonly combatants = new Map<string, Combatant>();
    phaseTimer: { clear(): void } | undefined;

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
      this.onMessage('*', (client, type) =>
        this.sendError(client, 'unsupportedMessage', `Desteklenmeyen mesaj: ${String(type)}`),
      );
    }

    override onJoin(client: Client, _options: unknown, auth: PlayerAuth): void {
      const team = this.assignTeam(auth.playerId);
      this.combatants.set(client.sessionId, { ...auth, team, placements: [] });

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

    override onLeave(client: Client): void {
      if (this.state.phase === 'waiting') {
        this.state.players.delete(client.sessionId);
        this.combatants.delete(client.sessionId);
        return;
      }
      // Maç başladıysa oyuncu yerinde kalır ve maç sürer.
      const player = this.state.players.get(client.sessionId);
      if (player) player.connected = false;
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
      if (duration !== null) {
        this.phaseTimer = this.clock.setTimeout(() => this.advancePhase(), duration);
      }
    }

    advancePhase(): void {
      const next = nextPhase(this.state.phase);
      if (next) this.enterPhase(next);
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
