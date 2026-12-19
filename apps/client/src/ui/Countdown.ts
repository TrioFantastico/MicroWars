import Phaser from 'phaser';
import { MS_PER_SECOND, secondsLeft } from '../flow/time';
import { FONT_FAMILY, FontSize, TextColors } from './theme';

/**
 * Aşama geri sayımı. Çevrimdışı: yerel bitiş zamanı (şimdi + süre).
 * Online'da (PR 6) bitiş zamanı sunucunun phaseEndsAt'i olur.
 */
export class Countdown {
  private readonly text: Phaser.GameObjects.Text;
  private readonly timer: Phaser.Time.TimerEvent;
  private done = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private endsAt: number,
    private readonly onDone: () => void,
  ) {
    this.text = scene.add
      .text(x, y, '', {
        fontFamily: FONT_FAMILY,
        fontSize: FontSize.heading,
        color: TextColors.primary,
      })
      .setOrigin(0.5);
    this.timer = scene.time.addEvent({ delay: 100, loop: true, callback: () => this.tick() });
    this.tick();
  }

  static fromSeconds(
    scene: Phaser.Scene,
    x: number,
    y: number,
    seconds: number,
    onDone: () => void,
  ) {
    return new Countdown(scene, x, y, Date.now() + seconds * MS_PER_SECOND, onDone);
  }

  /** Metin nesnesi; sahne bunu UI katmanına ekler. */
  get gameObject(): Phaser.GameObjects.Text {
    return this.text;
  }

  setEndsAt(endsAt: number): void {
    this.endsAt = endsAt;
    this.tick();
  }

  stop(): void {
    this.done = true;
    this.timer.remove();
  }

  private tick(): void {
    if (this.done) return;
    const left = secondsLeft(this.endsAt, Date.now());
    this.text.setText(String(left));
    if (left === 0) {
      this.stop();
      this.onDone();
    }
  }
}
