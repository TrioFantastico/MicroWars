import { describe, expect, it } from 'vitest';
import { parseStructureAtlas } from './structureAtlas';

const frame = (size: number) => ({ frame: { x: 0, y: 0, w: size, h: size } });

describe('parseStructureAtlas', () => {
  it('intact + destroyed + attack karelerini okur', () => {
    const json = {
      frames: {
        intact_00: frame(112),
        destroyed_00: frame(112),
        attack_00: frame(112),
        attack_01: frame(112),
      },
      meta: { animations: { attack: { frames: 2, fps: 10, loop: false } } },
    };
    expect(parseStructureAtlas(json)).toEqual({ frameSize: 112, attack: { frames: 2, fps: 10 } });
  });

  it('atış karesi eksikse animasyon yok, yapı yine çizilir', () => {
    const json = {
      frames: { intact_00: frame(96), destroyed_00: frame(96), attack_00: frame(96) },
      meta: { animations: { attack: { frames: 2, fps: 10 } } },
    };
    expect(parseStructureAtlas(json)).toEqual({ frameSize: 96, attack: null });
  });

  it('destroyed yoksa veya boyut farklıysa null', () => {
    expect(parseStructureAtlas({ frames: { intact_00: frame(96) } })).toBeNull();
    expect(
      parseStructureAtlas({ frames: { intact_00: frame(96), destroyed_00: frame(112) } }),
    ).toBeNull();
    expect(parseStructureAtlas('<html>')).toBeNull();
  });
});
