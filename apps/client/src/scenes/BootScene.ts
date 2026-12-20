import Phaser from 'phaser';
import { SceneKey } from '../flow/session';
import { hasResumeToken, resumeMatch } from '../net/OnlineMatch';
import { loadChampionSprites } from '../sprites/championSprites';
import { loadStructureSprites } from '../sprites/structureSprites';

export class BootScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Boot);
  }

  /**
   * Bağlantı bandı başlatılır, şampiyon ve yapı sprite'ları yüklenir (olmayanlar sessizce atlanır).
   * Saklı yeniden bağlanma token'ı varsa önce maça dönülür (sahneyi sunucu aşaması seçer);
   * olmazsa veya token yoksa Menü.
   */
  create(): void {
    this.scene.launch(SceneKey.Status);
    // Yükleyici paylaşıldığı için sırayla: şampiyonlar, sonra yapılar.
    void loadChampionSprites(this)
      .then(() => loadStructureSprites(this))
      .then(async () => {
        if (!hasResumeToken()) return false;
        try {
          await resumeMatch(this.game);
          return true;
        } catch {
          return false;
        }
      })
      .catch(() => false)
      .then((resumed) => {
        if (!resumed) this.scene.start(SceneKey.Menu);
      });
  }
}
