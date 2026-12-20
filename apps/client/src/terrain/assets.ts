import type { DecorKind, TerrainTexture } from './plan';

/** public/assets/terrain/ (Codex üretir). */
export const TERRAIN_TEXTURES: readonly TerrainTexture[] = ['grass', 'dry', 'dirt'];
export const terrainTextureKey = (t: TerrainTexture): string => `terrain:${t}`;
export const terrainPath = (t: TerrainTexture): string => `assets/terrain/${t}.png`;
export const DECOR_KEY = 'terrain:decor';
export const DECOR_PATHS = { json: 'assets/terrain/decor.json', png: 'assets/terrain/decor.png' };
export const DECOR_KINDS: readonly DecorKind[] = ['dirt_patch', 'tuft', 'stone', 'flower'];
/** Süs karesinde taban noktası. */
export const DECOR_ORIGIN = { x: 0.5, y: 0.75 } as const;

/** Atlas karelerini türe göre gruplar ("tuft_03" → tuft); her türden en az biri yoksa null. */
export function decorFrames(json: unknown): Record<DecorKind, string[]> | null {
  const frames = (json as { frames?: unknown } | null)?.frames;
  if (typeof frames !== 'object' || frames === null || Array.isArray(frames)) return null;
  const out = Object.fromEntries(DECOR_KINDS.map((k) => [k, [] as string[]])) as Record<
    DecorKind,
    string[]
  >;
  for (const name of Object.keys(frames).sort()) {
    const kind = DECOR_KINDS.find((k) => new RegExp(`^${k}_\\d+$`).test(name));
    if (kind) out[kind].push(name);
  }
  return DECOR_KINDS.every((k) => out[k].length > 0) ? out : null;
}
