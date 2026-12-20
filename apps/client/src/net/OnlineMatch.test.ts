import { beforeEach, describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import type { Room } from '@colyseus/sdk';
import { ServerMessage } from '@microwars/shared';
import { resetSession, SceneKey } from '../flow/session';
import { OnlineMatch } from './OnlineMatch';

/** Phaser SceneManager gibi: start/stop kuyruğa girer, sıradaki karede (step) işlenir. */
class FakeScenes {
  private queue: (() => void)[] = [];
  constructor(public active: string[]) {}

  getScenes() {
    return this.active.map((key) => ({
      scene: {
        key,
        start: (next: string) => this.queue.push(this.closing(key), this.opening(next)),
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
  private messages = new Map<string, (payload: unknown) => void>();
  private stateListener: (state: unknown) => void = () => undefined;

  onDrop(): void {}
  onReconnect(): void {}
  onLeave(): void {}
  leave(): Promise<void> {
    this.leaves += 1;
    return Promise.resolve();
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
  patch(phase: string, winner: number): void {
    const players = new Map([['me', { sessionId: 'me', team: 0, squad: [], ready: true }]]);
    this.stateListener({ phase, winner, phaseEndsAt: 0, battleTick: 0, players, units: new Map() });
  }
}

function open(scene: string) {
  const scenes = new FakeScenes([scene, SceneKey.Status]);
  const room = new FakeRoom();
  new OnlineMatch({ scene: scenes } as unknown as Phaser.Game, room as unknown as Room);
  return { scenes, room };
}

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
