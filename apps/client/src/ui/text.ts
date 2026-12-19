import Phaser from 'phaser';
import { FONT_FAMILY, FontSize, TextColors } from './theme';

export function addTitle(scene: Phaser.Scene, text: string, y = 80): Phaser.GameObjects.Text {
  return scene.add
    .text(scene.scale.width / 2, y, text, {
      fontFamily: FONT_FAMILY,
      fontSize: FontSize.heading,
      color: TextColors.primary,
    })
    .setOrigin(0.5);
}

export function addLabel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  color: string = TextColors.muted,
): Phaser.GameObjects.Text {
  return scene.add
    .text(x, y, text, { fontFamily: FONT_FAMILY, fontSize: FontSize.small, color, align: 'center' })
    .setOrigin(0.5);
}
