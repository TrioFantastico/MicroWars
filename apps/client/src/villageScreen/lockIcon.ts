import Phaser from 'phaser';
import { Colors } from '../ui/theme';

/** Kilit simgesi ölçüleri (px, görsel sabit). */
const LOCK = { bodyWidth: 18, bodyHeight: 14, shackleRadius: 6, shackleLine: 3 } as const;

/** Küçük asma kilit: gövde + halka; merkez (x, y). Kadro ve köy ekranı kullanır. */
export function addLockIcon(
  scene: Phaser.Scene,
  x: number,
  y: number,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  const top = -LOCK.bodyHeight / 2;
  g.lineStyle(LOCK.shackleLine, Colors.accent, 1);
  g.beginPath();
  g.arc(0, top, LOCK.shackleRadius, Math.PI, 0);
  g.strokePath();
  g.fillStyle(Colors.accent, 1);
  g.fillRect(-LOCK.bodyWidth / 2, top, LOCK.bodyWidth, LOCK.bodyHeight);
  return g;
}
