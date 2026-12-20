import Phaser from 'phaser';
import { SceneKey } from '../flow/session';
import { hasResumeToken, resumeMatch } from '../net/OnlineMatch';
import { loadChampionSprites } from '../sprites/championSprites';
import { loadEffectSprites } from '../sprites/effectSprites';
import { loadUiImages } from '../ui/uiImages';
import { loadStructureSprites } from '../sprites/structureSprites';
import { loadTerrain } from '../terrain/TerrainLayer';

export class BootScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Boot);
  }

  /**
   * Bağlantı bandı başlatılır, şampiyon ve yapı sprite'ları ile zemin dokuları yüklenir (olmayanlar sessizce atlanır).
   * Saklı yeniden bağlanma token'ı varsa önce maça dönülür (sahneyi sunucu aşaması seçer);
   * olmazsa veya token yoksa Menü.
   */
  create(): void {
    this.scene.launch(SceneKey.Status);
    // Geliştirmede ?sestest=1: yüklemeden sonra ses listesi (maça dönülmez).
    const soundTest =
      import.meta.env.DEV && new URLSearchParams(location.search).get('sestest') === '1';
    // Yükleyici paylaşıldığı için sırayla: şampiyonlar, yapılar, zemin, efektler, arayüz.
    void loadChampionSprites(this)
      .then(() => loadStructureSprites(this))
      .then(() => loadTerrain(this))
      .then(() => loadEffectSprites(this))
      .then(() => loadUiImages(this))
      .then(async () => {
        if (soundTest || !hasResumeToken()) return false;
        try {
          await resumeMatch(this.game);
          return true;
        } catch {
          return false;
        }
      })
      .catch(() => false)
      .then((resumed) => {
        if (soundTest) this.scene.start(SceneKey.SoundTest);
        else if (!resumed) this.scene.start(SceneKey.Menu);
      });
  }
}
