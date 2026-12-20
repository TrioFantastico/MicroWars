import { describe, expect, it } from 'vitest';
import { balance, type SimEvent } from '@microwars/shared';
import { screenToWorld, worldToScreen } from '../iso/projection';
import { isValidTarget } from './abilityTargeting';
import { FrameBuffer } from './frameBuffer';
import { meteorEffect, type MeteorEvent } from './meteorEvent';

const arena = Object.values(balance.arenas)[0]!;

describe('takım 1 oyuncusu: meteor hedefi', () => {
  it('ekran noktası kendi takımına göre dünyaya çevrilir, arena içinde ve rakip yarıda kalır', () => {
    // Arenanın üst kısmı (takım 1 için rakip yarı); izdüşüm 24x40 → yarım karo 16x8, origin (768, 64).
    const screen = { x: 640, y: 200 };
    const world = screenToWorld(screen, 1, arena);
    expect(world).toEqual({ x: 19.5, y: 27.5 });
    expect(world.y).toBeGreaterThan(arena.height / 2);
    expect(isValidTarget(world, false, arena)).toBe(true);
    // Takım 0'a göre çevrilseydi kendi yarısına düşerdi.
    expect(screenToWorld(screen, 0, arena)).toEqual({ x: 4.5, y: 12.5 });
  });

  it('arenanın ekrandaki her noktası x 0-W, y 0-H içinde bir dünya noktasına döner', () => {
    for (let x = 0; x <= arena.width; x += 2) {
      for (let y = 0; y <= arena.height; y += 2) {
        const world = screenToWorld(worldToScreen({ x, y }, 1, arena), 1, arena);
        expect(world.x).toBeCloseTo(x);
        expect(world.y).toBeCloseTo(y);
        expect(isValidTarget(world, false, arena)).toBe(true);
      }
    }
  });
});

describe('takım 1 oyuncusu: rakibin meteoru', () => {
  const cast: MeteorEvent = { type: 'meteor', tick: 3, phase: 'cast', team: 0, x: 12, y: 10 };
  const impact: MeteorEvent = { ...cast, tick: 43, phase: 'impact' };

  it('rakibin cast ve impactı takım filtresine takılmadan kırmızı (enemy) çizilir', () => {
    const c = meteorEffect(cast, 1);
    const i = meteorEffect(impact, 1);
    expect(c).toEqual({ kind: 'cast', key: '0:12:10', side: 'enemy', ownCast: false });
    expect(i).toEqual({ kind: 'impact', key: '0:12:10', side: 'enemy', ownCast: false });
  });

  it('kendi cast hakkı düşürür, mavi (own) çizilir', () => {
    const own = meteorEffect({ ...cast, team: 1 }, 1);
    expect(own).toMatchObject({ kind: 'cast', side: 'own', ownCast: true });
  });

  it('tampondan iki olay da çizilen tick ulaşınca çıkar', () => {
    const b = new FrameBuffer(100, 50);
    const frame = (tick: number) => ({ tick, units: [], structures: [], events: [] });
    const drawn: SimEvent[] = [];
    for (let t = 2; t <= 50; t += 2) {
      b.pushFrame(frame(t));
      if (t === 4) b.pushEvents([cast]);
      if (t === 44) b.pushEvents([impact]);
      b.advance(100);
      drawn.push(...b.takeEvents());
    }
    b.advance(1000);
    drawn.push(...b.takeEvents());
    expect(drawn).toEqual([cast, impact]);
    expect(drawn.map((e) => meteorEffect(e as MeteorEvent, 1).side)).toEqual(['enemy', 'enemy']);
  });
});
