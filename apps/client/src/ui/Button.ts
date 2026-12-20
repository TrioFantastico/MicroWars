import Phaser from 'phaser';
import { sound } from '../audio/SoundManager';
import { Colors, FONT_FAMILY, FontSize, MIN_TOUCH, TextColors } from './theme';

export interface ButtonOptions {
  width?: number;
  height?: number;
  fontSize?: string;
}

/**
 * Dokunmatik ve fare için ortak buton: pointer olayları ikisini de kapsar.
 * Tık, basılan butonun üzerinde bırakılınca (pointerup) sayılır.
 */
export class Button extends Phaser.GameObjects.Container {
  private readonly bg: Phaser.GameObjects.Rectangle;
  private readonly label: Phaser.GameObjects.Text;
  private enabled = true;
  private pressed = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    text: string,
    onClick: () => void,
    options: ButtonOptions = {},
  ) {
    super(scene, x, y);
    const width = Math.max(options.width ?? 280, MIN_TOUCH);
    const height = Math.max(options.height ?? MIN_TOUCH, MIN_TOUCH);

    this.bg = scene.add
      .rectangle(0, 0, width, height, Colors.panel)
      .setStrokeStyle(2, Colors.accent);
    this.label = scene.add
      .text(0, 0, text, {
        fontFamily: FONT_FAMILY,
        fontSize: options.fontSize ?? FontSize.body,
        color: TextColors.primary,
      })
      .setOrigin(0.5);
    this.add([this.bg, this.label]);
    this.setSize(width, height);

    this.bg.setInteractive({ useHandCursor: true });
    this.bg.on('pointerover', () => this.enabled && this.bg.setFillStyle(Colors.panelHover));
    this.bg.on('pointerout', () => {
      this.pressed = false;
      this.refresh();
    });
    this.bg.on('pointerdown', () => {
      this.pressed = this.enabled;
    });
    this.bg.on('pointerup', () => {
      if (this.enabled && this.pressed) {
        sound.play('button');
        onClick();
      }
      this.pressed = false;
    });

    scene.add.existing(this);
  }

  setText(text: string): this {
    this.label.setText(text);
    return this;
  }

  /** Yazıyı buton merkezine göre kaydırır (ör. yanında görsel varken). */
  setLabelOffset(x: number, y: number): this {
    this.label.setPosition(x, y);
    return this;
  }

  /** Dokunma alanı (buton merkezine göre, px); görünüm değişmez. */
  setTouchArea(left: number, top: number, width: number, height: number): this {
    const { width: w, height: h } = this.bg;
    // Dikdörtgenin yerel başlangıcı sol üst köşesidir.
    (this.bg.input?.hitArea as Phaser.Geom.Rectangle | undefined)?.setTo(
      left + w / 2,
      top + h / 2,
      width,
      height,
    );
    return this;
  }

  setEnabled(enabled: boolean): this {
    this.enabled = enabled;
    this.refresh();
    return this;
  }

  private refresh(): void {
    this.bg.setFillStyle(this.enabled ? Colors.panel : Colors.panelDisabled);
    this.label.setColor(this.enabled ? TextColors.primary : TextColors.disabled);
  }
}
