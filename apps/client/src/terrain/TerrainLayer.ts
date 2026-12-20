import Phaser from 'phaser';
import type { Vec2 } from '@microwars/shared';
import type { IsoConfig } from '../iso/projection';
import {
  DECOR_KEY,
  DECOR_ORIGIN,
  DECOR_PATHS,
  decorFrames,
  TERRAIN_TEXTURES,
  terrainPath,
  terrainTextureKey,
} from './assets';
import type { DecorKind, TerrainPlan } from './plan';

/** Bir doku karesinin kapladığı mantıksal birim (512 px doku → bu kadar karo). */
const TEXTURE_SPAN_UNITS = 8;
/** Süs atlası yarım karo genişliği 16 px için çizildi (yapı sprite'larıyla aynı). */
const DECOR_HALF_TILE_WIDTH = 16;
/** Kamera yakınlaşınca bulanık olmasın diye zemin bu çözünürlükte çizilir. */
const RESOLUTION = 2;

let decor: Record<DecorKind, string[]> | null = null;

async function isImage(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    return res.ok && (res.headers.get('content-type') ?? '').startsWith('image/');
  } catch {
    return false;
  }
}

/**
 * Zemin dokuları ve süs atlası. Biri eksik/bozuksa hiçbiri yüklenmez ve eski zemin çizilir
 * (Vite olmayan dosyaya 200 + index.html döndürdüğü için önce doğrulanır).
 */
export async function loadTerrain(scene: Phaser.Scene): Promise<void> {
  try {
    const [json, ...images] = await Promise.all([
      fetch(DECOR_PATHS.json).then((r) => (r.ok ? (r.json() as Promise<unknown>) : null)),
      ...[...TERRAIN_TEXTURES.map(terrainPath), DECOR_PATHS.png].map(isImage),
    ]);
    const frames = decorFrames(json);
    if (!frames || images.some((ok) => !ok)) return;
    const load = scene.load;
    for (const t of TERRAIN_TEXTURES) load.image(terrainTextureKey(t), terrainPath(t));
    load.atlas(DECOR_KEY, DECOR_PATHS.png, json as object);
    await new Promise<void>((resolve) => {
      load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
      load.start();
    });
    const ready =
      TERRAIN_TEXTURES.every((t) => scene.textures.exists(terrainTextureKey(t))) &&
      scene.textures.exists(DECOR_KEY);
    decor = ready ? frames : null;
  } catch {
    decor = null;
  }
}

/** Dokular yüklü mü (değilse çağıran eski zemini çizer). */
export function terrainReady(): boolean {
  return decor !== null;
}

/**
 * Planı sahne açılışında bir kez tek dokuya (canvas) çizer ve görüntüsünü döner; kare başına
 * maliyeti yoktur. toScreen planın mantıksal koordinatını ekrana çevirir; doku deseni iso
 * dönüşümüyle döşenir. Dokular yoksa null.
 */
export function drawTerrain(
  scene: Phaser.Scene,
  key: string,
  plan: TerrainPlan,
  toScreen: (p: Vec2) => Vec2,
  iso: IsoConfig,
): Phaser.GameObjects.Image | null {
  if (!decor) return null;
  const { width, height } = scene.scale;
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const canvas = scene.textures.createCanvas(key, width * RESOLUTION, height * RESOLUTION);
  if (!canvas) return null;
  const ctx = canvas.context;
  ctx.setTransform(RESOLUTION, 0, 0, RESOLUTION, 0, 0);
  ctx.imageSmoothingEnabled = true;

  const k = TEXTURE_SPAN_UNITS / 512;
  for (const fill of plan.fills) {
    const img = scene.textures.get(terrainTextureKey(fill.texture)).getSourceImage();
    const pattern = ctx.createPattern(img as CanvasImageSource, 'repeat');
    if (!pattern) continue;
    // Doku pikseli → görünüm birimi → ekran (2:1 izometrik).
    pattern.setTransform(
      new DOMMatrix([
        k * iso.halfTileWidth,
        k * iso.halfTileHeight,
        -k * iso.halfTileWidth,
        k * iso.halfTileHeight,
        iso.originX,
        iso.originY,
      ]),
    );
    ctx.fillStyle = pattern;
    ctx.beginPath();
    fill.polygon.forEach((p, i) => {
      const s = toScreen(p);
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
    ctx.fill();
  }

  // Süsler zeminin (ilk dolgu: tüm alan) dışına taşmasın.
  const outer = plan.fills[0]?.polygon ?? [];
  ctx.save();
  ctx.beginPath();
  outer.forEach((p, i) => {
    const s = toScreen(p);
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
  ctx.clip();
  const atlas = scene.textures.get(DECOR_KEY);
  const source = atlas.getSourceImage() as CanvasImageSource;
  const base = iso.halfTileWidth / DECOR_HALF_TILE_WIDTH;
  // Önce arkadakiler (ekranY küçük), örtüşmede öndeki üstte kalsın.
  const placed = plan.decor.map((d) => ({ d, s: toScreen(d.at) })).sort((a, b) => a.s.y - b.s.y);
  for (const { d, s } of placed) {
    const names = decor[d.kind];
    const frame = atlas.get(names[d.variant % names.length]!);
    const w = frame.cutWidth * base * d.scale;
    const h = frame.cutHeight * base * d.scale;
    ctx.globalAlpha = d.alpha;
    ctx.drawImage(
      source,
      frame.cutX,
      frame.cutY,
      frame.cutWidth,
      frame.cutHeight,
      s.x - w * DECOR_ORIGIN.x,
      s.y - h * DECOR_ORIGIN.y,
      w,
      h,
    );
  }
  ctx.restore();
  ctx.globalAlpha = 1;
  canvas.setFilter(Phaser.Textures.FilterMode.LINEAR);
  canvas.refresh();
  return scene.add
    .image(0, 0, key)
    .setOrigin(0)
    .setScale(1 / RESOLUTION);
}
