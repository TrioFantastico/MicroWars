import type { StructureTypeId } from '@microwars/shared';

/** Yapı sprite karesinde taban merkezi (assets/CODEX_TASK.md). */
export const STRUCTURE_ORIGIN = { x: 0.5, y: 0.75 } as const;

export interface StructureAtlasInfo {
  /** Kare kenarı (px, kare). */
  frameSize: number;
  /** Atış animasyonu; yalnızca saldıran savunmalarda. */
  attack: { frames: number; fps: number } | null;
}

export const structureTextureKey = (type: StructureTypeId): string => `structure:${type}`;
export const structureAttackAnimKey = (type: StructureTypeId): string => `structure:${type}:attack`;
export const structureFrame = (anim: 'intact' | 'destroyed' | 'attack', index = 0): string =>
  `${anim}_${String(index).padStart(2, '0')}`;

/** Dosya yolları: public/assets/structures/<id>/. */
export function structurePaths(type: StructureTypeId): { json: string; png: string } {
  const base = `assets/structures/${type}/${type}`;
  return { json: `${base}.json`, png: `${base}.png` };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function positiveInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v > 0;
}

/** Karenin kenarı; kare değilse veya eksikse null. */
function frameSide(frames: Record<string, unknown>, name: string): number | null {
  const entry = frames[name];
  if (!isRecord(entry) || !isRecord(entry.frame)) return null;
  const { w, h } = entry.frame;
  return positiveInt(w) && w === h ? w : null;
}

/**
 * Yapı atlasını doğrular: intact_00 ve destroyed_00 zorunlu, aynı kare boyutunda. meta.animations
 * içinde attack varsa tüm kareleri bulunmalı; yoksa atış animasyonu yok sayılır. Bozuksa null:
 * yapı renkli kutu olarak çizilir.
 */
export function parseStructureAtlas(json: unknown): StructureAtlasInfo | null {
  if (!isRecord(json) || !isRecord(json.frames)) return null;
  const frames = json.frames;
  const size = frameSide(frames, structureFrame('intact'));
  if (size === null || frameSide(frames, structureFrame('destroyed')) !== size) return null;
  const anims = isRecord(json.meta) && isRecord(json.meta.animations) ? json.meta.animations : {};
  const a = anims.attack;
  let attack: StructureAtlasInfo['attack'] = null;
  if (isRecord(a) && positiveInt(a.frames) && typeof a.fps === 'number' && a.fps > 0) {
    const all = Array.from({ length: a.frames }, (_, i) =>
      frameSide(frames, structureFrame('attack', i)),
    );
    if (all.every((s) => s === size)) attack = { frames: a.frames, fps: a.fps };
  }
  return { frameSize: size, attack };
}
