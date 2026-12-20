import { describe, expect, it } from 'vitest';
import { arcHeight, FLIGHT, flightAt, orbFlightMs } from './flight';
import { parseEffectAtlas } from '../sprites/effectAtlas';
import atlas from '../../public/assets/effects/effects.json';

describe('mermi uçuşu', () => {
  const from = { x: 0, y: 100 };
  const to = { x: 200, y: 100 };

  it('uçlarda kaynak ve hedef, ortada yukarı yay', () => {
    const h = arcHeight(from, to);
    expect(h).toBe(Math.min(FLIGHT.maxArc, 200 * FLIGHT.arcRatio));
    expect(flightAt(from, to, 0, h)).toMatchObject({ x: 0, y: 100 });
    expect(flightAt(from, to, 1, h).x).toBeCloseTo(200);
    expect(flightAt(from, to, 1, h).y).toBeCloseTo(100);
    expect(flightAt(from, to, 0.5, h).y).toBeCloseTo(100 - h);
  });

  it('yön: başta yukarı, tepede yatay, sonda aşağı', () => {
    const h = arcHeight(from, to);
    expect(flightAt(from, to, 0, h).angle).toBeLessThan(0);
    expect(flightAt(from, to, 0.5, h).angle).toBeCloseTo(0);
    expect(flightAt(from, to, 1, h).angle).toBeGreaterThan(0);
  });

  it('uzun atışta yay üst sınırlı', () => {
    expect(arcHeight({ x: 0, y: 0 }, { x: 5000, y: 0 })).toBe(FLIGHT.maxArc);
  });

  it('büyü topu: yaysız düz çizgi, süre mesafeyle artar ve 250 ms ile sınırlı', () => {
    const b = { x: 200, y: 300 };
    expect(flightAt(from, b, 0.5, 0)).toEqual({ x: 100, y: 200, angle: Math.PI / 4 });
    const at = (x: number) => orbFlightMs({ x: 0, y: 0 }, { x, y: 0 });
    expect(at(0)).toBe(FLIGHT.orb.minMs);
    expect(at(120)).toBeLessThan(at(180));
    expect(at(5000)).toBe(250);
  });
});

describe('efekt atlası', () => {
  it('depodaki atlas geçerli: ok, iz, büyü topu, kıvılcım', () => {
    const info = parseEffectAtlas(atlas);
    expect(info).not.toBeNull();
    expect(info!.hit_spark).toEqual({ frames: 4, fps: 20, loop: false });
    expect(info!.magic_orb.loop).toBe(true);
    expect(info!.blue_fireball).toMatchObject({ frames: 4, loop: true });
    expect(info!.blue_burst).toMatchObject({ frames: 4, loop: false });
  });

  it('eksik kare ya da HTML yanıtı reddedilir', () => {
    expect(parseEffectAtlas('<html>')).toBeNull();
    const broken = structuredClone(atlas) as { frames: Record<string, unknown> };
    delete broken.frames.hit_spark_03;
    expect(parseEffectAtlas(broken)).toBeNull();
  });
});
