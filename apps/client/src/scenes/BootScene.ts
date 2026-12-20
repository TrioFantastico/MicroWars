import Phaser from 'phaser';
import { SceneKey } from '../flow/session';
import { hasResumeToken, resumeMatch } from '../net/OnlineMatch';
import { loadChampionSprites } from '../sprites/championSprites';

export class BootScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Boot);
  }

  /**
   * Bağlantı bandı başlatılır, şampiyon sprite'ları yüklenir (olmayanlar sessizce atlanır).
   * Saklı yeniden bağlanma token'ı varsa önce maça dönülür (sahneyi sunucu aşaması seçer);
   * olmazsa veya token yoksa Menü.
   */
  create(): void {
    this.scene.launch(SceneKey.Status);
    void loadChampionSprites(this)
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
