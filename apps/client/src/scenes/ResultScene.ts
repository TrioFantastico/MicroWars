import Phaser from 'phaser';
import { getSession, SceneKey } from '../flow/session';
import { Button } from '../ui/Button';
import { addLabel, addTitle } from '../ui/text';

export class ResultScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Result);
  }

  create(): void {
    const { width, height } = this.scale;
    const { winner, team } = getSession();
    const text = winner === -1 ? 'Sonuç bekleniyor' : winner === team ? 'Zafer!' : 'Yenilgi';

    addTitle(this, 'Sonuç');
    addTitle(this, text, height / 2 - 40);
    addLabel(this, width / 2, height / 2 + 20, '(yer tutucu: gerçek sonuç sim/sunucudan gelecek)');
    new Button(this, width / 2, height - 120, 'Menüye Dön', () => this.scene.start(SceneKey.Menu));
  }
}
