import Phaser from 'phaser';
import { balance, type ChampionId } from '@microwars/shared';
import {
  ANIM_NAMES,
  animKey,
  championPaths,
  frameName,
  maskTextureKey,
  parseAtlas,
  SPRITE_ORIGIN,
  textureKey,
  type AtlasInfo,
} from './atlas';
import { DRAWN_DIRECTIONS, drawnFacing, INITIAL_FACING, type DrawnDirection } from './facing';
import { outlineRgba, spriteScaleFromQuery, type Rect } from '../battle/unitLook';

/** Savaştaki şampiyon sprite ölçeğinin varsayılanı (görsel). */
const DEFAULT_SPRITE_SCALE = 0.8;

/** Tüm şampiyon sprite'larının ölçeği; geliştirmede `?olcek=0.7` ile denenir. */
export const SPRITE_SCALE = spriteScaleFromQuery(
  typeof location === 'undefined' ? '' : location.search,
  import.meta.env.DEV,
  DEFAULT_SPRITE_SCALE,
);

/** Karakter çevresindeki kontur (yüklemede bir kez dokuya işlenir). */
const OUTLINE_COLOR = { r: 12, g: 14, b: 20, a: 255 } as const;
/** Ayak gölgesi dokusu: yumuşak kenarlı koyu daire. */
export const SHADOW_TEXTURE = 'unit:shadow';
const SHADOW = { size: 64, alpha: 0.55 } as const;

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
  addShadowTexture(scene);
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
    const drawn = addOutlinedTexture(scene, id, atlas!.info) ?? texture;
    registerAnims(scene, id, drawn, atlas!.info);
    loaded.set(id, {
      id,
      atlas: atlas!.info,
      texture: drawn,
      mask: scene.textures.exists(mask) ? mask : null,
    });
  }
}

/** Atlastaki tüm karelerin dikdörtgenleri (doğrulanmış adlarla). */
function frameRects(texture: Phaser.Textures.Texture, info: AtlasInfo): Rect[] {
  const rects: Rect[] = [];
  for (const name of ANIM_NAMES) {
    for (const dir of DRAWN_DIRECTIONS) {
      for (let i = 0; i < info.anims[name].frames; i++) {
        const f = texture.get(frameName(name, dir, i));
        rects.push({ x: f.cutX, y: f.cutY, w: f.cutWidth, h: f.cutHeight });
      }
    }
  }
  return rects;
}

/**
 * Renkli atlasın 1 px koyu konturlu kopyasını bir kez üretir (kare başına maliyet yok).
 * Kareler aynı adlarla kopyalanır; başarısızsa null (konturusuz doku kullanılır).
 */
function addOutlinedTexture(scene: Phaser.Scene, id: ChampionId, info: AtlasInfo): string | null {
  const key = `${textureKey(id)}:outlined`;
  if (scene.textures.exists(key)) return key;
  const source = scene.textures.get(textureKey(id));
  const image = source.getSourceImage();
  if (!(image instanceof HTMLImageElement || image instanceof HTMLCanvasElement)) return null;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0);
  const rects = frameRects(source, info);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  pixels.data.set(outlineRgba(pixels.data, canvas.width, rects, OUTLINE_COLOR));
  ctx.putImageData(pixels, 0, 0);
  const outlined = scene.textures.addCanvas(key, canvas);
  if (!outlined) return null;
  for (const name of ANIM_NAMES) {
    for (const dir of DRAWN_DIRECTIONS) {
      for (let i = 0; i < info.anims[name].frames; i++) {
        const fn = frameName(name, dir, i);
        const f = source.get(fn);
        outlined.add(fn, 0, f.cutX, f.cutY, f.cutWidth, f.cutHeight);
      }
    }
  }
  return key;
}

/** Ayak gölgesi: merkezden kenara solan koyu daire, bir kez üretilir. */
function addShadowTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(SHADOW_TEXTURE)) return;
  const tex = scene.textures.createCanvas(SHADOW_TEXTURE, SHADOW.size, SHADOW.size);
  if (!tex) return;
  const ctx = tex.getContext();
  const r = SHADOW.size / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, `rgba(0,0,0,${SHADOW.alpha})`);
  g.addColorStop(0.55, `rgba(0,0,0,${SHADOW.alpha * 0.7})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SHADOW.size, SHADOW.size);
  tex.refresh();
  // pixelArt açıkken bile gölge yumuşak kalsın.
  tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/** Animasyonlar oyun genelinde bir kez tanımlanır (AnimationManager globaldir). */
function registerAnims(
  scene: Phaser.Scene,
  id: ChampionId,
  texture: string,
  info: AtlasInfo,
): void {
  for (const name of ANIM_NAMES) {
    const { frames, fps, loop } = info.anims[name];
    for (const dir of DRAWN_DIRECTIONS) {
      const key = animKey(id, name, dir);
      if (scene.anims.exists(key)) continue;
      scene.anims.create({
        key,
        frames: Array.from({ length: frames }, (_, i) => ({
          key: texture,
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

/**
 * Yerleşim önizlemesi için duran asker: idle ilk karesi, kendi başlangıç yönü, savaştaki ölçek;
 * maske takım rengiyle boyanır. Taban noktası (x, y). Sprite yoksa null.
 */
export function addChampionFigure(
  scene: Phaser.Scene,
  id: ChampionId,
  x: number,
  y: number,
  color: number,
): Phaser.GameObjects.Container | null {
  const sprite = championSprite(id);
  if (!sprite) return null;
  const { dir, flipX } = drawnFacing(INITIAL_FACING.own);
  const make = (texture: string) =>
    scene.add
      .sprite(0, 0, texture, frameName('idle', dir, 0))
      .setOrigin(SPRITE_ORIGIN.x, SPRITE_ORIGIN.y)
      .setScale(SPRITE_SCALE)
      .setFlipX(flipX);
  const parts = [make(sprite.texture)];
  if (sprite.mask) parts.push(make(sprite.mask).setTint(color));
  return scene.add.container(x, y, parts);
}
