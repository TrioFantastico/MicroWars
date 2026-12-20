import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { Room } from '@colyseus/sdk';
import { ServerMessage } from '@microwars/shared';
import { getSession, resetSession, SceneKey } from '../flow/session';
import { connectMatch, currentMatch, leaveMatch, NetError, OnlineMatch } from './OnlineMatch';
import { RAID_RESUME_MIN_MS } from './raidSubmit';

const { guestLogin, joinOrCreate, create } = vi.hoisted(() => ({
  guestLogin: vi.fn(),
  joinOrCreate: vi.fn(),
  create: vi.fn(),
}));
vi.mock('./device', () => ({ getDeviceId: () => 'device' }));
vi.mock('./auth', () => ({ guestLogin }));
vi.mock('@colyseus/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@colyseus/sdk')>()),
  Client: class {
    joinOrCreate = joinOrCreate;
    create = create;
  },
}));

/** Phaser SceneManager gibi: start/stop kuyruğa girer, sıradaki karede (step) işlenir. */
class FakeScenes {
  private queue: (() => void)[] = [];
  /** Son start çağrısının sahne verisi. */
  data: object | undefined;
  constructor(public active: string[]) {}

  getScenes() {
    return this.active.map((key) => ({
      scene: {
        key,
        start: (next: string, data?: object) => {
          this.data = data;
          this.queue.push(this.closing(key), this.opening(next));
        },
        stop: (target: string) => this.queue.push(this.closing(target)),
      },
    }));
  }

  step(): void {
    for (const op of this.queue.splice(0)) op();
  }

  private closing = (key: string) => () => {
    this.active = this.active.filter((k) => k !== key);
  };

  private opening = (key: string) => () => {
    if (!this.active.includes(key)) this.active.push(key);
  };
}

class FakeRoom {
  roomId = '123456';
  sessionId = 'me';
  reconnectionToken = 'token';
  reconnection = { enabled: false };
  state = undefined;
  leaves = 0;
  sent: { type: string; payload: unknown }[] = [];
  private messages = new Map<string, (payload: unknown) => void>();
  private stateListener: (state: unknown) => void = () => undefined;

  onDrop(): void {}
  onReconnect(): void {}
  onLeave(): void {}
  leave(): Promise<void> {
    this.leaves += 1;
    return Promise.resolve();
  }
  send(type: string, payload: unknown): void {
    this.sent.push({ type, payload });
  }
  onStateChange(listener: (state: unknown) => void): void {
    this.stateListener = listener;
  }
  onMessage(type: string, listener: (payload: unknown) => void): void {
    this.messages.set(type, listener);
  }
  receive(type: string, payload: unknown): void {
    this.messages.get(type)?.(payload);
  }
  patch(phase: string, winner: number, phaseEndsAt = 0): void {
    const players = new Map([['me', { sessionId: 'me', team: 0, squad: [], ready: true }]]);
    this.stateListener({ phase, winner, phaseEndsAt, battleTick: 0, players, units: new Map() });
  }
}

function open(scene: string, resumed = false) {
  const scenes = new FakeScenes([scene, SceneKey.Status]);
  const room = new FakeRoom();
  const match = new OnlineMatch(
    { scene: scenes } as unknown as Phaser.Game,
    room as unknown as Room,
    resumed,
  );
  return { scenes, room, match };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('connectMatch', () => {
  const game = { scene: new FakeScenes([SceneKey.Lobby]) } as unknown as Phaser.Game;

  beforeEach(() => {
    vi.resetAllMocks();
    resetSession({ kind: 'quick' });
    guestLogin.mockResolvedValue({ token: 'token' });
  });
  afterEach(() => leaveMatch());

  it.each([true, false])('geç gelen hızlı odayı bırakır (Vazgeç: %s)', async (cancel) => {
    const pending = deferred<FakeRoom>();
    joinOrCreate.mockReturnValueOnce(pending.promise);
    const first = connectMatch(game);
    await Promise.resolve();
    expect(joinOrCreate).toHaveBeenCalledOnce();

    if (cancel) {
      leaveMatch();
      resetSession({ kind: 'create' });
      create.mockResolvedValueOnce(new FakeRoom());
    } else {
      joinOrCreate.mockResolvedValueOnce(new FakeRoom());
    }
    const latest = await connectMatch(game);
    expect(latest).toBeInstanceOf(OnlineMatch);
    const lateRoom = new FakeRoom();
    pending.resolve(lateRoom);
    expect(await first).toBeNull();
    expect(lateRoom.leaves).toBe(1);
    expect(currentMatch()).toBe(latest);
  });

  it('giriş sırasında ikinci çağrı gelirse yalnız sonuncusu oda arar', async () => {
    joinOrCreate.mockResolvedValueOnce(new FakeRoom());
    const first = connectMatch(game);
    const second = connectMatch(game);
    expect(await first).toBeNull();
    expect(await second).toBeInstanceOf(OnlineMatch);
    expect(joinOrCreate).toHaveBeenCalledOnce();
  });

  it.each(['login', 'join'])('iptalden sonraki hatayı sessizce yok sayar (%s)', async (step) => {
    const pending = deferred<never>();
    const request = step === 'login' ? guestLogin : joinOrCreate;
    request.mockReturnValueOnce(pending.promise);
    const match = connectMatch(game);
    await Promise.resolve();
    expect(request).toHaveBeenCalledOnce();
    leaveMatch();
    pending.reject(new Error('offline'));
    expect(await match).toBeNull();
  });

  it('bağlandığı maçı etkinleştirir', async () => {
    joinOrCreate.mockResolvedValueOnce(new FakeRoom());
    const match = await connectMatch(game);
    expect(match).toBeInstanceOf(OnlineMatch);
    expect(currentMatch()).toBe(match);
  });

  it('güncel denemenin oda hatasını NetError olarak iletir', async () => {
    joinOrCreate.mockRejectedValueOnce(new Error('offline'));
    await expect(connectMatch(game)).rejects.toBeInstanceOf(NetError);
  });
});

describe('OnlineMatch sahne geçişi', () => {
  beforeEach(() => resetSession({ kind: 'create' }));

  it("aşama 'raid' ve raidStart aynı karede gelince yalnız Baskın açılır", () => {
    const { scenes, room } = open(SceneKey.Transition);
    room.patch('raid', 0);
    room.receive(ServerMessage.RaidStart, { seed: 1 });
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Raid]);
  });

  it('raidStart sonraki karede gelince bekleme ekranından Baskın açılır', () => {
    const { scenes, room } = open(SceneKey.Transition);
    room.patch('raid', 0);
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Waiting]);
    room.receive(ServerMessage.RaidStart, { seed: 1 });
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Raid]);
  });

  it('canlı baskın önceki tekrar verisini boş nesneyle değiştirir', () => {
    const { scenes, room } = open(SceneKey.Transition);
    room.patch('raid', 0);
    room.receive(ServerMessage.RaidStart, { seed: 2 });
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Raid]);
    // Phaser veri verilmezse sahnenin önceki verisini korur.
    expect(scenes.data).toEqual({});
  });

  it('bekleme ve rapor aynı karede gelince yalnız Sonuç açılır', () => {
    const { scenes, room, match } = open(SceneKey.Transition);
    room.patch('raid', 0);
    room.receive(ServerMessage.RaidStart, { seed: 1 });
    scenes.step();
    match.showWaitingForReport();
    expect(scenes.data).toEqual({ reason: 'report' });
    room.receive(ServerMessage.Report, {});
    match.showWaitingForReport();
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Result]);
  });

  it('iptalden sonra gelen noOpponent hata ekranını açmaz', () => {
    const { scenes, room, match } = open(SceneKey.Lobby);
    match.leave();
    room.receive(ServerMessage.Error, { code: 'noOpponent', message: '' });
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Lobby, SceneKey.Status]);
  });

  it('hızlı maçta rakip bulunamayınca oda bırakılır, uyarı ekranı açılır', () => {
    const { scenes, room } = open(SceneKey.Lobby);
    room.receive(ServerMessage.Error, { code: 'noOpponent', message: '' });
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Error]);
    expect(room.leaves).toBe(1);
  });

  it('savunan bekleme ekranında kalır', () => {
    const { scenes, room } = open(SceneKey.Waiting);
    room.patch('raid', 1);
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Waiting]);
  });
});

describe('OnlineMatch baskında sayfa yenileme (saldıran)', () => {
  beforeEach(() => resetSession({ kind: 'create' }));

  const raid = { seed: 1 };
  const endsIn = (ms: number) => Date.now() + ms;

  it('raidStart ilk durumdan önce gelse de (gecikmeli ağ) Baskın açılır ve açık kalır', () => {
    const { scenes, room } = open(SceneKey.Boot, true);
    room.receive(ServerMessage.RaidStart, raid);
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Boot, SceneKey.Status]);
    room.patch('raid', 0, endsIn(40_000));
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Raid]);
    expect(getSession().raidInput).toEqual(raid);
    room.patch('raid', 0, endsIn(40_000));
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Raid]);
    expect(room.sent).toEqual([]);
  });

  it('raidStart bekleme ekranı açıldıktan sonra gelince Baskın açılır', () => {
    const { scenes, room } = open(SceneKey.Boot, true);
    room.patch('raid', 0, endsIn(40_000));
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Waiting]);
    room.receive(ServerMessage.RaidStart, raid);
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Raid]);
  });

  it('15 sn’den az kaldıysa boş komut gider, rapor beklenir ve gösterilir', () => {
    const { scenes, room } = open(SceneKey.Boot, true);
    room.patch('raid', 0, endsIn(RAID_RESUME_MIN_MS - 1000));
    room.receive(ServerMessage.RaidStart, raid);
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Waiting]);
    expect(scenes.data).toEqual({ reason: 'report' });
    expect(room.sent).toEqual([{ type: 'raidSubmit', payload: { commands: [] } }]);
    room.receive(ServerMessage.Report, {});
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Result]);
  });

  it('rapor ilk durumdan önce gelse de Sonuç açılır', () => {
    const { scenes, room } = open(SceneKey.Boot, true);
    room.receive(ServerMessage.Report, {});
    room.patch('result', 0);
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Result]);
  });

  it('kısa kopmada (sayfa açık) az süre kalsa da süren baskın kesilmez', () => {
    const { scenes, room } = open(SceneKey.Transition);
    room.patch('raid', 0, endsIn(60_000));
    room.receive(ServerMessage.RaidStart, raid);
    scenes.step();
    room.patch('raid', 0, endsIn(5000));
    room.receive(ServerMessage.RaidStart, raid);
    scenes.step();
    expect(scenes.active).toEqual([SceneKey.Status, SceneKey.Raid]);
    expect(room.sent).toEqual([]);
  });
});
