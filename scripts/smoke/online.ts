import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { Client, type Room } from '@colyseus/sdk';
import {
  balance,
  ClientMessage,
  defaultPlacements,
  ROOM_NAME,
  ROOM_CODE_LENGTH,
  ServerMessage,
  type BattleResult,
  type MatchReport,
  type MatchStateShape,
  type RaidInput,
  type Resources,
  type ServerMessagePayloads,
  type Team,
} from '@microwars/shared';

const server = process.env.SERVER_URL ?? 'wss://microwarsserver-production.up.railway.app';
const squad = ['barbar', 'barbar', 'okcu', 'okcu', 'goblin'];
const started = performance.now();
const rooms: Room[] = [];

function finish(error?: unknown) {
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  const reason = error instanceof Error ? error.message : String(error);
  console.log(
    error ? `FAIL (${seconds} sn) ${reason.replace(/\s+/g, ' ')}` : `PASS (${seconds} sn)`,
  );
  process.exit(error ? 1 : 0);
}
setTimeout(() => finish(new Error('120 sn zaman aşımı')), 120_000);

async function request<T>(path: string, options: RequestInit): Promise<T> {
  const url = new URL(path, server.replace(/^ws/, 'http'));
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`${path} HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

function profile(token: string) {
  return request<Resources & { id: string }>('/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function guest(team: Team) {
  const { token } = await request<{ token: string }>('/auth/guest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId: randomUUID() }),
  });
  const before = await profile(token);
  console.log(`Takım ${team} misafir girişi ve GET /me gold=${before.gold} wood=${before.wood}`);
  return { team, token, before };
}

/** Sayfa yenileme: bağlantı izinsiz kapanır, yeni istemci saklı token ile aynı koltuğa döner. */
async function refresh(room: Room<unknown, MatchStateShape>) {
  const token = room.reconnectionToken;
  room.removeAllListeners();
  room.reconnection.enabled = false;
  await room.leave(false);
  const back = await new Client(server).reconnect<MatchStateShape>(token);
  rooms.splice(rooms.indexOf(room), 1, back);
  return back;
}

function play(first: Room<unknown, MatchStateShape>, team: Team) {
  const placements = defaultPlacements(
    {
      squad: squad.map((championId) => ({ championId })),
      team,
      placements: [],
      arenaId: Object.keys(balance.arenas)[0]!,
    },
    balance,
  );

  return new Promise<MatchReport>((resolve, reject) => {
    let ready = false;
    let winner: Team | undefined;
    let submitted = false;
    let firstRaid: RaidInput | undefined;
    const fail = (message: string) => reject(new Error(`Takım ${team} ${message}`));
    const listen = (room: Room<unknown, MatchStateShape>) => {
      room.onError((code, message) => fail(`${code} ${message}`));
      room.onLeave((code) => fail(`oda kapandı ${code}`));
      room.onDrop((code) => fail(`bağlantı kesildi ${code}`));
      room.onMessage(ServerMessage.Error, ({ code, message }: ServerMessagePayloads['error']) =>
        fail(`${code} ${message}`),
      );
      room.onMessage(ServerMessage.BattleEvents, () => {});
      room.onMessage(ServerMessage.Transition, () => {});
      room.onMessage(ServerMessage.OpponentPlacements, () =>
        console.log(`Takım ${team} rakip yerleşimini aldı, savaş başladı`),
      );
      room.onStateChange((state) => {
        if (ready || state.phase !== 'placement') return;
        ready = true;
        room.send(ClientMessage.Place, { placements });
        room.send(ClientMessage.Ready, {});
        console.log(`Takım ${team} yerleşim ve hazır gönderdi`);
      });
      room.onMessage(ServerMessage.BattleResult, (result: BattleResult) => {
        winner = result.winner;
        if (winner !== team) return;
        console.log(`Savaşı takım ${team} kazandı`);
        room.send(ClientMessage.RaidDecision, { raid: true });
        console.log('Kazanan baskını kabul etti');
      });
      room.onMessage(ServerMessage.RaidStart, (input: RaidInput) => {
        if (winner !== team || submitted) return fail('beklenmeyen raidStart');
        if (!firstRaid) {
          firstRaid = input;
          console.log('Baskın başladı, saldıran sayfayı yeniliyor');
          refresh(room).then(listen, (error: unknown) => fail(`dönemedi: ${String(error)}`));
          return;
        }
        if (room.state?.phase !== 'raid') return fail('dönüşte raidStart durumdan önce geldi');
        if (!isDeepStrictEqual(input, firstRaid)) return fail('dönüşte farklı raidStart geldi');
        room.send(ClientMessage.RaidSubmit, { commands: [] });
        submitted = true;
        console.log('Yenileyen saldıran aynı raidStart ile döndü, komutsuz raidSubmit gönderdi');
      });
      room.onMessage(ServerMessage.Report, (report: MatchReport) => {
        if (!ready || report.winner !== winner || !report.raid || (team === winner && !submitted))
          return fail('eksik veya tutarsız maç raporu');
        console.log(`Takım ${team} baskın raporunu aldı`);
        resolve(report);
      });
    };
    listen(first);
  });
}

/**
 * Hızlı maç: iki arayan aynı odada buluşur, bekleyen kodlu odaya düşmez. Maç oynanmaz.
 * Canlıda o an arayan gerçek bir oyuncu varsa onunla eşleşilebilir ve adım başarısız olur.
 */
async function quickMatch(tokens: string[], privateCode: string) {
  const quick: Room<unknown, MatchStateShape>[] = [];
  for (const token of tokens) {
    const room = await new Client(server).joinOrCreate<MatchStateShape>(ROOM_NAME, {
      token,
      squad,
      mode: 'quick',
    });
    rooms.push(room);
    quick.push(room);
    assert.notEqual(room.roomId, privateCode, 'hızlı maç kodlu odaya düştü');
  }
  const [a, b] = quick as [Room<unknown, MatchStateShape>, Room<unknown, MatchStateShape>];
  assert.equal(a.roomId, b.roomId, 'hızlı maçta iki oyuncu eşleşmedi (başka arayan olabilir)');
  await new Promise<void>((resolve) => {
    const check = (state: MatchStateShape) => state.phase === 'intro' && resolve();
    b.onStateChange(check);
    if (b.state?.phase) check(b.state);
  });
  await Promise.all(quick.map((room) => room.leave()));
  rooms.splice(0, rooms.length, ...rooms.filter((room) => !quick.includes(room as typeof a)));
  console.log(`Hızlı maçta iki oyuncu ${a.roomId} odasında eşleşti`);
}

async function run() {
  const host = await guest(0);
  const guestPlayer = await guest(1);
  assert.notEqual(host.before.id, guestPlayer.before.id);
  const first = await new Client(server).create<MatchStateShape>(ROOM_NAME, {
    token: host.token,
    squad,
  });
  rooms.push(first);
  const code = first.roomId;
  assert.match(code, new RegExp(`^[0-9]{${ROOM_CODE_LENGTH}}$`));
  console.log(`Takım 0 kadrosuyla ${code} odasını açtı`);
  await quickMatch([host.token, guestPlayer.token], code);
  const second = await new Client(server).joinById<MatchStateShape>(code, {
    token: guestPlayer.token,
    squad,
  });
  rooms.push(second);
  console.log(`Takım 1 kadrosuyla ${code} odasına katıldı`);
  const reports = await Promise.all([play(first, 0), play(second, 1)]);
  assert.equal(reports[0].winner, reports[1].winner);
  const after = await Promise.all([profile(host.token), profile(guestPlayer.token)]);
  for (const { team, before } of [host, guestPlayer]) {
    const current = after[team];
    const report = reports[team];
    assert.equal(current.id, before.id);
    const expected =
      team === report.winner ? balance.economy.battleWin : balance.economy.battleLoss;
    // Komutsuz baskında asker bırakılmaz, ganimet ve savunmacı kaybı sıfırdır.
    for (const key of ['gold', 'wood'] as const) {
      assert.equal(report.defenderLoss[key], 0);
      assert.equal(report.earned[key], expected[key]);
      assert.equal(
        current[key] - before[key],
        expected[key],
        `Takım ${team} ${key} farkı hatalı, beklenen ${expected[key]}, alınan ${current[key] - before[key]}`,
      );
    }
    console.log(
      `Takım ${team} GET /me gold +${current.gold - before.gold} wood +${current.wood - before.wood}`,
    );
  }
}

run()
  .finally(() => Promise.all(rooms.map((room) => room.leave())))
  .then(() => finish(), finish);
