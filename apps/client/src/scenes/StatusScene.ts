import Phaser from 'phaser';
import { getConnectionStatus, statusText } from '../flow/connectionStatus';
import { SceneKey } from '../flow/session';
import { Colors, FONT_FAMILY, FontSize, TextColors } from '../ui/theme';

/** Bant üst UI şeridinin (64 px) hemen altında. */
const BANNER = { y: 100, height: 44, padX: 32, alpha: 0.85 } as const;

/**
 * Her sahnenin üstünde duran bağlantı bandı (Boot'ta bir kez başlatılır, hiç kapanmaz).
 * Sahne listesinde en sonda olduğu için en üstte çizilir; etkileşimli nesnesi yok.
 */
export class StatusScene extends Phaser.Scene {
  private bg!: Phaser.GameObjects.Rectangle;
  private label!: Phaser.GameObjects.Text;
  private shown: string | null = null;

  constructor() {
    super(SceneKey.Status);
  }

  create(): void {
    const { width } = this.scale;
    this.shown = null;
    this.bg = this.add
      .rectangle(width / 2, BANNER.y, width, BANNER.height, Colors.panel, BANNER.alpha)
      .setVisible(false);
    this.label = this.add
      .text(width / 2, BANNER.y, '', {
        fontFamily: FONT_FAMILY,
        fontSize: FontSize.body,
        color: TextColors.primary,
      })
      .setOrigin(0.5)
      .setVisible(false);
  }

  override update(): void {
    const text = statusText(getConnectionStatus());
    if (text === this.shown) return;
    this.shown = text;
    this.bg.setVisible(text !== null);
    this.label.setVisible(text !== null).setText(text ?? '');
    if (text) this.bg.setSize(this.label.width + BANNER.padX * 2, BANNER.height);
  }
}
