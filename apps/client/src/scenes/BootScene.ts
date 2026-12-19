import Phaser from 'phaser';
import { SceneKey } from '../flow/session';

export class BootScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Boot);
  }

  create(): void {
    this.scene.start(SceneKey.Menu);
  }
}
