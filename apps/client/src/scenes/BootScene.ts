import Phaser from 'phaser';
import { SceneKey } from '../flow/session';
import { loadChampionSprites } from '../sprites/championSprites';

export class BootScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Boot);
  }

  /** Şampiyon sprite'ları yüklenir (olmayanlar sessizce atlanır), sonra Menü. */
  create(): void {
    void loadChampionSprites(this).finally(() => this.scene.start(SceneKey.Menu));
  }
}
