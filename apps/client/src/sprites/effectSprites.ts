import Phaser from 'phaser';
import {
  EFFECT_ANIMS,
  EFFECTS_PATHS,
  EFFECTS_TEXTURE,
  effectAnimKey,
  effectFrame,
  parseEffectAtlas,
  type EffectAtlasInfo,
} from './effectAtlas';

let info: EffectAtlasInfo | null = null;

/** Efekt atlası yüklendiyse bilgisi; yoksa null (eski çizgi/halka efektleri). */
export function effectAtlas(): EffectAtlasInfo | null {
  return info;
}

/** public/assets/effects/ atlasını dener; yoksa ya da bozuksa sessizce atlanır. */
export async function loadEffectSprites(scene: Phaser.Scene): Promise<void> {
  let json: unknown;
  try {
    const res = await fetch(EFFECTS_PATHS.json);
    if (!res.ok) return;
    json = await res.json();
  } catch {
    return;
  }
  const parsed = parseEffectAtlas(json);
  if (!parsed) return;
  const load = scene.load;
  load.atlas(EFFECTS_TEXTURE, EFFECTS_PATHS.png, json as object);
  await new Promise<void>((resolve) => {
    load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
    load.start();
  });
  if (!scene.textures.exists(EFFECTS_TEXTURE)) return;
  for (const anim of EFFECT_ANIMS) {
    const key = effectAnimKey(anim);
    if (scene.anims.exists(key)) continue;
    const a = parsed[anim];
    scene.anims.create({
      key,
      frames: Array.from({ length: a.frames }, (_, i) => ({
        key: EFFECTS_TEXTURE,
        frame: effectFrame(anim, i),
      })),
      frameRate: a.fps,
      repeat: a.loop ? -1 : 0,
    });
  }
  info = parsed;
}
