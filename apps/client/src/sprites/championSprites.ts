import Phaser from 'phaser';
import { balance, type ChampionId } from '@microwars/shared';
import {
  ANIM_NAMES,
  animKey,
  championPaths,
  frameName,
  maskTextureKey,
  parseAtlas,
  textureKey,
  type AtlasInfo,
} from './atlas';
import { DRAWN_DIRECTIONS, type DrawnDirection } from './facing';

/** Tüm şampiyon sprite'larının ölçeği (görsel). */
export const SPRITE_SCALE = 1;

export interface ChampionSprite {
  id: ChampionId;
  atlas: AtlasInfo;
  texture: string;
  /** Maske yüklenemediyse null (takım rengi yalnızca ayak elipsinde). */
  mask: string | null;
}

const loaded = new Map<ChampionId, ChampionSprite>();

/** Sprite'ı yüklenmiş şampiyon; yoksa undefined (daire görünümü). */
export function championSprite(id: ChampionId): ChampionSprite | undefined {
  return loaded.get(id);
}

async function fetchAtlas(url: string): Promise<{ json: unknown; info: AtlasInfo } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const json: unknown = await res.json();
    const info = parseAtlas(json);
    return info ? { json, info } : null;
  } catch {
    // Dosya yok veya JSON değil (ör. geliştirme sunucusunun index.html yanıtı): sessizce atla.
    return null;
  }
}

/**
 * balance.json'daki her şampiyon için public/assets/champions/<id>/ atlasını ve maskesini dener.
 * Yeni şampiyon eklemek yalnızca dosya koymaktır. Eksik/bozuk dosya sessizce atlanır.
 */
export async function loadChampionSprites(scene: Phaser.Scene): Promise<void> {
  const ids = Object.keys(balance.champions);
  const found = await Promise.all(
    ids.map(async (id) => ({ id, atlas: await fetchAtlas(championPaths(id).json) })),
  );
  const queued = found.filter((f) => f.atlas !== null);
  if (queued.length === 0) return;

  const load = scene.load;
  for (const { id, atlas } of queued) {
    const paths = championPaths(id);
    load.atlas(textureKey(id), paths.png, atlas!.json as object);
    load.atlas(maskTextureKey(id), paths.mask, atlas!.json as object);
  }
  await new Promise<void>((resolve) => {
    load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
    load.start();
  });

  for (const { id, atlas } of queued) {
    const texture = textureKey(id);
    if (!scene.textures.exists(texture)) continue;
    const mask = maskTextureKey(id);
    registerAnims(scene, id, atlas!.info);
    loaded.set(id, {
      id,
      atlas: atlas!.info,
      texture,
      mask: scene.textures.exists(mask) ? mask : null,
    });
  }
}

/** Animasyonlar oyun genelinde bir kez tanımlanır (AnimationManager globaldir). */
function registerAnims(scene: Phaser.Scene, id: ChampionId, info: AtlasInfo): void {
  for (const name of ANIM_NAMES) {
    const { frames, fps, loop } = info.anims[name];
    for (const dir of DRAWN_DIRECTIONS) {
      const key = animKey(id, name, dir);
      if (scene.anims.exists(key)) continue;
      scene.anims.create({
        key,
        frames: Array.from({ length: frames }, (_, i) => ({
          key: textureKey(id),
          frame: frameName(name, dir, i),
        })),
        frameRate: fps,
        repeat: loop ? -1 : 0,
      });
    }
  }
}

/** Bir animasyonun bir kez oynama süresi (ms). */
export function animDurationMs(sprite: ChampionSprite, name: (typeof ANIM_NAMES)[number]): number {
  const a = sprite.atlas.anims[name];
  return (a.frames / a.fps) * 1000;
}

/** Thumbnail'ın baktığı yön (kameraya). */
const THUMB_DIR: DrawnDirection = 'G';

/**
 * Menü/Kadro/Yerleşim kartı için küçük idle görseli; sprite yoksa null.
 * Kare, verilen kutu yüksekliğine sığdırılır ve kutunun ortasına konur.
 */
export function addChampionThumb(
  scene: Phaser.Scene,
  id: ChampionId,
  x: number,
  y: number,
  size: number,
): Phaser.GameObjects.Sprite | null {
  const sprite = championSprite(id);
  if (!sprite) return null;
  const thumb = scene.add
    .sprite(x, y, sprite.texture, frameName('idle', THUMB_DIR, 0))
    .setOrigin(0.5)
    .setScale(size / sprite.atlas.frameSize);
  thumb.play(animKey(id, 'idle', THUMB_DIR));
  return thumb;
}

/** Var olan thumbnail'ı başka şampiyona çevirir (sprite yoksa gizler). */
export function setChampionThumb(
  thumb: Phaser.GameObjects.Sprite,
  id: ChampionId | null,
  size: number,
): boolean {
  const sprite = id ? championSprite(id) : undefined;
  if (!sprite || !id) {
    thumb.stop().setVisible(false);
    return false;
  }
  thumb
    .setTexture(sprite.texture, frameName('idle', THUMB_DIR, 0))
    .setScale(size / sprite.atlas.frameSize)
    .setVisible(true);
  thumb.play(animKey(id, 'idle', THUMB_DIR), true);
  return true;
}
