import Phaser from 'phaser';
import { prefersReducedMotion, ShakeArbiter } from './shake';

type Pinned = Phaser.GameObjects.Components.Transform;

/**
 * Ana kamerayı sarsar (en güçlüsü geçerli, sönerek). Aynı kamerada duran UI kapsayıcıları
 * (pinned) ters yönde kaydırılır: üst ve alt şerit sarsılmaz. "Hareketi azalt" açıksa kapalı.
 */
export class Shaker {
  private readonly arbiter = new ShakeArbiter();
  private applied = { x: 0, y: 0 };

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly pinned: () => readonly Pinned[] = () => [],
  ) {
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.tick, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      scene.events.off(Phaser.Scenes.Events.UPDATE, this.tick, this),
    );
  }

  shake(ms: number, px: number): void {
    if (prefersReducedMotion()) return;
    this.arbiter.request(this.scene.time.now, ms, px);
  }

  private tick(): void {
    const o = this.arbiter.offset(this.scene.time.now, Math.random);
    const x = Math.round(o.x);
    const y = Math.round(o.y);
    const dx = x - this.applied.x;
    const dy = y - this.applied.y;
    if (dx === 0 && dy === 0) return;
    this.applied = { x, y };
    const cam = this.scene.cameras.main;
    cam.scrollX += dx;
    cam.scrollY += dy;
    for (const p of this.pinned()) {
      p.x += dx;
      p.y += dy;
    }
  }
}
