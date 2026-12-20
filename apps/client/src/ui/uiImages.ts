import Phaser from 'phaser';

/** Arayüz görselleri: public/assets/ui/<ad>.png. Yoksa çağıran bugünkü yazıyı kullanır. */
export const UI_IMAGES = [
  'logo',
  'gold',
  'wood',
  'banner',
  'meteor',
  'sound_on',
  'sound_off',
] as const;
export type UiImage = (typeof UI_IMAGES)[number];

const textureKey = (name: UiImage): string => `ui_${name}`;
const loaded = new Set<UiImage>();
const listeners = new Set<() => void>();

/** Yükleme bitince bir kez çağrılır (Boot'tan önce kurulan ses butonu için); aboneliği kaldırır. */
export function onUiImagesLoaded(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Yüklenmişse doku anahtarı, yoksa null. */
export function uiImage(name: UiImage): string | null {
  return loaded.has(name) ? textureKey(name) : null;
}

/** Hepsini dener; olmayan (404 ya da Vite'ın HTML yedeği) yüklenemez ve sessizce atlanır. */
export async function loadUiImages(scene: Phaser.Scene): Promise<void> {
  const load = scene.load;
  for (const name of UI_IMAGES) {
    if (!scene.textures.exists(textureKey(name)))
      load.image(textureKey(name), `assets/ui/${name}.png`);
  }
  await new Promise<void>((resolve) => {
    load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
    load.start();
  });
  for (const name of UI_IMAGES) {
    if (scene.textures.exists(textureKey(name))) loaded.add(name);
  }
  for (const l of [...listeners]) l();
}
