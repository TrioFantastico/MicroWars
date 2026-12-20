/**
 * Efekt atlası (public/assets/effects/effects.json, saf doğrulama). Kareler: arrow (tek kare,
 * sağa bakar) ve animasyonlar arrow_trail_NN, magic_orb_NN, hit_spark_NN,
 * blue_fireball_NN (sağa uçar), blue_burst_NN (meta.animations).
 */
export const EFFECTS_TEXTURE = 'fx_effects';
export const EFFECTS_PATHS = {
  json: 'assets/effects/effects.json',
  png: 'assets/effects/effects.png',
} as const;

export const EFFECT_ANIMS = [
  'arrow_trail',
  'magic_orb',
  'hit_spark',
  'blue_fireball',
  'blue_burst',
] as const;
export type EffectAnim = (typeof EFFECT_ANIMS)[number];
export const ARROW_FRAME = 'arrow';

export interface EffectAnimInfo {
  frames: number;
  fps: number;
  loop: boolean;
}

export type EffectAtlasInfo = Record<EffectAnim, EffectAnimInfo>;

export const effectFrame = (anim: EffectAnim, i: number): string =>
  `${anim}_${String(i).padStart(2, '0')}`;
export const effectAnimKey = (anim: EffectAnim): string => `fx_${anim}`;

/** Atlası doğrular: arrow karesi ve her animasyonun tüm kareleri olmalı; yoksa null. */
export function parseEffectAtlas(json: unknown): EffectAtlasInfo | null {
  if (typeof json !== 'object' || json === null) return null;
  const { frames, meta } = json as { frames?: Record<string, unknown>; meta?: unknown };
  const anims = (meta as { animations?: Record<string, Partial<EffectAnimInfo>> } | undefined)
    ?.animations;
  if (!frames || typeof frames !== 'object' || !anims || !(ARROW_FRAME in frames)) return null;
  const out: Partial<EffectAtlasInfo> = {};
  for (const anim of EFFECT_ANIMS) {
    const a = anims[anim];
    if (!a || !(Number(a.frames) > 0) || !(Number(a.fps) > 0)) return null;
    const count = Number(a.frames);
    for (let i = 0; i < count; i++) if (!(effectFrame(anim, i) in frames)) return null;
    out[anim] = { frames: count, fps: Number(a.fps), loop: a.loop === true };
  }
  return out as EffectAtlasInfo;
}
