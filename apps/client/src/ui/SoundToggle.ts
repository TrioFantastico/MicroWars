import Phaser from 'phaser';
import { sound } from '../audio/SoundManager';
import { Colors } from './theme';

/** Görsel ölçüler (px): kutu, dokunma alanı ve hoparlör çizimi. */
const BOX = { size: 36, alpha: 0.85, stroke: 2 } as const;
const HIT = 48;
const ICON = { body: 6, cone: 8, height: 12, line: 2, wave: [6, 10], cross: 5 } as const;

/**
 * Küçük ses aç/kapa butonu (hoparlör; kapalıyken çarpı). Tercih SoundManager'da kalıcı.
 * Sayaçla çakışmasın diye sağ üst köşede küçük durur; yeri setPosition ile değişir.
 */
export class SoundToggle extends Phaser.GameObjects.Container {
  private readonly icon: Phaser.GameObjects.Graphics;
  private readonly unsubscribe: () => void;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y);
    const bg = scene.add
      .rectangle(0, 0, BOX.size, BOX.size, Colors.panel, BOX.alpha)
      .setStrokeStyle(BOX.stroke, Colors.accent);
    this.icon = scene.add.graphics();
    const hit = scene.add
      .zone(0, 0, HIT, HIT)
      .setInteractive({ useHandCursor: true })
      .on('pointerup', () => sound.toggleMuted());
    this.add([bg, this.icon, hit]);
    this.draw(sound.isMuted);
    this.unsubscribe = sound.onMutedChange((muted) => this.draw(muted));
    this.once(Phaser.GameObjects.Events.DESTROY, () => this.unsubscribe());
    scene.add.existing(this);
  }

  private draw(muted: boolean): void {
    const g = this.icon.clear();
    const left = -(ICON.body + ICON.cone) / 2 - 2;
    const h = ICON.height;
    g.fillStyle(Colors.accent, 1);
    g.fillRect(left, -h / 4, ICON.body, h / 2);
    g.fillTriangle(
      left + ICON.body,
      -h / 4,
      left + ICON.body + ICON.cone,
      -h / 2,
      left + ICON.body + ICON.cone,
      h / 2,
    );
    g.fillTriangle(
      left + ICON.body,
      -h / 4,
      left + ICON.body + ICON.cone,
      h / 2,
      left + ICON.body,
      h / 4,
    );
    const cx = left + ICON.body + ICON.cone + 2;
    g.lineStyle(ICON.line, Colors.accent, 1);
    if (muted) {
      const c = ICON.cross;
      g.lineBetween(cx + 1, -c, cx + 1 + 2 * c, c);
      g.lineBetween(cx + 1, c, cx + 1 + 2 * c, -c);
    } else {
      for (const r of ICON.wave) {
        g.beginPath();
        g.arc(cx - 2, 0, r, -Math.PI / 4, Math.PI / 4);
        g.strokePath();
      }
    }
  }
}
