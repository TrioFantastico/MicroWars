import Phaser from 'phaser';
import { SceneKey } from '../flow/session';
import { NET_ERROR_TEXT } from '../net/errors';
import { Button } from '../ui/Button';
import { addLabel, addTitle } from '../ui/text';
import { TextColors } from '../ui/theme';

const MESSAGE_Y = 300;
const BUTTON_Y = 520;

/** Bağlantı hataları ve bulunamayan rakip (Türkçe); buradan yalnızca Menü'ye dönülür (Menü odadan çıkar). */
export class ErrorScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Error);
  }

  create(data: { message?: string }): void {
    const { width } = this.scale;
    const noOpponent = data.message === NET_ERROR_TEXT.noOpponent;
    addTitle(this, noOpponent ? 'Hızlı Maç' : 'Bağlantı Hatası');
    addLabel(
      this,
      width / 2,
      MESSAGE_Y,
      data.message ?? NET_ERROR_TEXT.unreachable,
      TextColors.primary,
    );
    new Button(this, width / 2, BUTTON_Y, 'Menü', () => this.scene.start(SceneKey.Menu));
  }
}
