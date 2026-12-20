import Phaser from 'phaser';
import { balance, type StructureTypeId } from '@microwars/shared';
import {
  parseStructureAtlas,
  structureAttackAnimKey,
  structureFrame,
  structurePaths,
  structureTextureKey,
  type StructureAtlasInfo,
} from './structureAtlas';

export interface StructureSprite {
  type: StructureTypeId;
  atlas: StructureAtlasInfo;
  texture: string;
  /** Atış animasyonunun anahtarı; yoksa null. */
  attackAnim: string | null;
}

const loaded = new Map<StructureTypeId, StructureSprite>();

/** Sprite'ı yüklenmiş yapı; yoksa undefined (renkli kutu). */
export function structureSprite(type: StructureTypeId): StructureSprite | undefined {
  return loaded.get(type);
}

async function fetchAtlas(url: string): Promise<{ json: object; info: StructureAtlasInfo } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const json: unknown = await res.json();
    const info = parseStructureAtlas(json);
    return info ? { json: json as object, info } : null;
  } catch {
    // Dosya yok veya JSON değil (geliştirme sunucusu index.html döndürür): sessizce atla.
    return null;
  }
}

/**
 * balance.json'daki her bina ve savunma için public/assets/structures/<id>/ atlasını dener.
 * Yeni yapı = yalnızca dosya koymak. Eksik/bozuk dosya sessizce atlanır.
 */
export async function loadStructureSprites(scene: Phaser.Scene): Promise<void> {
  const types = [...Object.keys(balance.buildings), ...Object.keys(balance.defenses)];
  const found = await Promise.all(
    types.map(async (type) => ({ type, atlas: await fetchAtlas(structurePaths(type).json) })),
  );
  const queued = found.filter(
    (f): f is { type: string; atlas: NonNullable<typeof f.atlas> } => f.atlas !== null,
  );
  if (queued.length === 0) return;
  const load = scene.load;
  for (const { type, atlas } of queued) {
    load.atlas(structureTextureKey(type), structurePaths(type).png, atlas.json);
  }
  await new Promise<void>((resolve) => {
    load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
    load.start();
  });
  for (const { type, atlas } of queued) {
    const texture = structureTextureKey(type);
    if (!scene.textures.exists(texture)) continue;
    let attackAnim: string | null = null;
    const attack = atlas.info.attack;
    if (attack) {
      attackAnim = structureAttackAnimKey(type);
      if (!scene.anims.exists(attackAnim)) {
        scene.anims.create({
          key: attackAnim,
          frames: Array.from({ length: attack.frames }, (_, i) => ({
            key: texture,
            frame: structureFrame('attack', i),
          })),
          frameRate: attack.fps,
          repeat: 0,
        });
      }
    }
    loaded.set(type, { type, atlas: atlas.info, texture, attackAnim });
  }
}
