import { describe, expect, it } from 'vitest';
import { ANIM_NAMES, championPaths, frameName, parseAtlas, type AnimName } from './atlas';
import { DRAWN_DIRECTIONS } from './facing';

const META: Record<AnimName, { frames: number; fps: number; loop: boolean }> = {
  idle: { frames: 4, fps: 6, loop: true },
  walk: { frames: 6, fps: 10, loop: true },
  attack: { frames: 6, fps: 10, loop: false },
  death: { frames: 6, fps: 10, loop: false },
};

function atlas(size = 64): { frames: Record<string, unknown>; meta: unknown } {
  const frames: Record<string, unknown> = {};
  for (const a of ANIM_NAMES) {
    for (const d of DRAWN_DIRECTIONS) {
      for (let i = 0; i < META[a].frames; i++) {
        frames[frameName(a, d, i)] = { frame: { x: 0, y: 0, w: size, h: size } };
      }
    }
  }
  return { frames, meta: { animations: META } };
}

describe('parseAtlas', () => {
  it('geçerli atlastan kare boyutu ve fps', () => {
    const info = parseAtlas(atlas());
    expect(info?.frameSize).toBe(64);
    expect(info?.anims.idle).toEqual({ frames: 4, fps: 6, loop: true });
    expect(info?.anims.death.loop).toBe(false);
    expect(parseAtlas(atlas(96))?.frameSize).toBe(96);
  });

  it('eksik kare, eksik animasyon, desteklenmeyen boyut veya bozuk veri reddedilir', () => {
    const missing = atlas();
    delete missing.frames['walk_KD_03'];
    expect(parseAtlas(missing)).toBeNull();
    expect(
      parseAtlas({ frames: atlas().frames, meta: { animations: { idle: META.idle } } }),
    ).toBeNull();
    expect(parseAtlas(atlas(48))).toBeNull();
    expect(parseAtlas('<!DOCTYPE html>')).toBeNull();
    expect(parseAtlas(null)).toBeNull();
  });

  it('kare adı iki haneli', () => {
    expect(frameName('walk', 'GD', 5)).toBe('walk_GD_05');
  });

  it('dosya yolları şampiyon id klasöründe', () => {
    expect(championPaths('barbar')).toEqual({
      json: 'assets/champions/barbar/barbar.json',
      png: 'assets/champions/barbar/barbar.png',
      mask: 'assets/champions/barbar/barbar_mask.png',
    });
  });
});
