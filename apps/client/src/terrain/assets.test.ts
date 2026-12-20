import { describe, expect, it } from 'vitest';
import { decorFrames } from './assets';

describe('decorFrames', () => {
  it('kareleri türe göre gruplar', () => {
    const frames = Object.fromEntries(
      ['dirt_patch_00', 'tuft_01', 'tuft_00', 'stone_00', 'flower_00', 'other'].map((n) => [n, {}]),
    );
    expect(decorFrames({ frames })).toEqual({
      dirt_patch: ['dirt_patch_00'],
      tuft: ['tuft_00', 'tuft_01'],
      stone: ['stone_00'],
      flower: ['flower_00'],
    });
  });

  it('eksik tür veya bozuk JSON → null', () => {
    expect(decorFrames({ frames: { tuft_00: {} } })).toBeNull();
    expect(decorFrames('<html>')).toBeNull();
  });
});
