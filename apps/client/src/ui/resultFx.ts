import Phaser from 'phaser';
import { countUpText, hasResourceNumbers } from './countUp';
import { ResourceText } from './ResourceText';

/** Görsel sabitler. */
const POP = { ms: 450, from: 0.3, ease: 'Back.easeOut' } as const;
const COUNT = { ms: 900, delayMs: 250 } as const;

/** Başlık ("Zafer!") küçükten kısa bir büyümeyle gelir. */
export function popIn(scene: Phaser.Scene, text: Phaser.GameObjects.Text): void {
  text.setScale(POP.from);
  scene.tweens.add({ targets: text, scale: 1, duration: POP.ms, ease: POP.ease });
}

/** Sahnedeki altın/odun içeren yazılar sıfırdan sayarak gerçek değere çıkar. */
export function countUpResources(scene: Phaser.Scene): void {
  const texts = scene.children.list.filter(
    (o): o is Phaser.GameObjects.Text | ResourceText =>
      (o instanceof Phaser.GameObjects.Text || o instanceof ResourceText) &&
      hasResourceNumbers(o.text),
  );
  if (!texts.length) return;
  const finals = texts.map((t) => t.text);
  texts.forEach((t, i) => t.setText(countUpText(finals[i]!, 0)));
  scene.tweens.addCounter({
    from: 0,
    to: 1,
    delay: COUNT.delayMs,
    duration: COUNT.ms,
    onUpdate: (tween) => {
      const p = tween.getValue() ?? 0;
      texts.forEach((t, i) => t.setText(countUpText(finals[i]!, p)));
    },
    onComplete: () => texts.forEach((t, i) => t.setText(finals[i]!)),
  });
}
