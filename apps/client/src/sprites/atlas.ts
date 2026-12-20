import type { ChampionId, UnitState } from '@microwars/shared';
import { DRAWN_DIRECTIONS, type DrawnDirection } from './facing';

/** İstemcideki animasyon adları (assets/CODEX_TASK.md). */
export type AnimName = 'idle' | 'walk' | 'attack' | 'death';
export const ANIM_NAMES: readonly AnimName[] = ['idle', 'walk', 'attack', 'death'];

export const ANIM_FOR_STATE: Record<UnitState, AnimName> = {
  idle: 'idle',
  moving: 'walk',
  attacking: 'attack',
  dead: 'death',
};

/** Desteklenen kare boyutları (px). */
export const FRAME_SIZES: readonly number[] = [64, 96];
/** Ayak noktası: karenin %50 / %75'i. */
export const SPRITE_ORIGIN = { x: 0.5, y: 0.75 } as const;

export interface AnimInfo {
  frames: number;
  fps: number;
  loop: boolean;
}

export interface AtlasInfo {
  frameSize: number;
  anims: Record<AnimName, AnimInfo>;
}

export const textureKey = (id: ChampionId): string => `champion:${id}`;
export const maskTextureKey = (id: ChampionId): string => `champion:${id}:mask`;
export const animKey = (id: ChampionId, anim: AnimName, dir: DrawnDirection): string =>
  `champion:${id}:${anim}:${dir}`;
export const frameName = (anim: AnimName, dir: DrawnDirection, index: number): string =>
  `${anim}_${dir}_${String(index).padStart(2, '0')}`;

/** Dosya yolları: public/assets/champions/<id>/. */
export function championPaths(id: ChampionId): { json: string; png: string; mask: string } {
  const base = `assets/champions/${id}/${id}`;
  return { json: `${base}.json`, png: `${base}.png`, mask: `${base}_mask.png` };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function positive(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

/**
 * Atlas JSON'unu doğrular: dört animasyon (meta.animations, fps dahil), 5 yönün tüm kareleri,
 * hepsi aynı kare boyutunda (64 veya 96). Eksik/bozuksa null: birim daire görünümünde kalır.
 */
export function parseAtlas(json: unknown): AtlasInfo | null {
  if (!isRecord(json) || !isRecord(json.frames) || !isRecord(json.meta)) return null;
  const frames = json.frames;
  const animations = json.meta.animations;
  if (!isRecord(animations)) return null;

  const anims = {} as Record<AnimName, AnimInfo>;
  for (const name of ANIM_NAMES) {
    const a = animations[name];
    if (!isRecord(a) || !positive(a.frames) || !Number.isInteger(a.frames) || !positive(a.fps)) {
      return null;
    }
    anims[name] = { frames: a.frames, fps: a.fps, loop: a.loop === true };
  }

  let frameSize: number | null = null;
  for (const name of ANIM_NAMES) {
    for (const dir of DRAWN_DIRECTIONS) {
      for (let i = 0; i < anims[name].frames; i++) {
        const f = frames[frameName(name, dir, i)];
        if (!isRecord(f) || !isRecord(f.frame)) return null;
        const { w, h } = f.frame;
        if (w !== h || typeof w !== 'number' || !FRAME_SIZES.includes(w)) return null;
        if (frameSize !== null && w !== frameSize) return null;
        frameSize = w;
      }
    }
  }
  return frameSize === null ? null : { frameSize, anims };
}
