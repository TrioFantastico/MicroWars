import Phaser from 'phaser';
import { resourceSegments, type Segment } from './resourceSegments';
import { uiImage } from './uiImages';

/** İkon boyu yazı boyunun bu katı; ikonla yazı arası (px). */
const ICON = { ratio: 1.15, gap: 3 } as const;
const DEFAULT_FONT_PX = 18;

/**
 * Altın/odun miktarlarında sözcüğün yerine ikon (assets/ui/gold, wood). İkon yüklenmemişse
 * bugünkü yazı aynen çıkar. Text gibi setText / text / setOrigin; parça düzeni aynı kaldıkça
 * nesneler yeniden kurulmaz (sayaç animasyonu her karede yazar).
 */
export class ResourceText extends Phaser.GameObjects.Container {
  private raw = '';
  private alignX = 0.5;
  private signature = '';
  private parts: (Phaser.GameObjects.Text | Phaser.GameObjects.Image)[] = [];

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    text: string,
    private readonly style: Phaser.Types.GameObjects.Text.TextStyle,
  ) {
    super(scene, x, y);
    scene.add.existing(this);
    this.setText(text);
  }

  get text(): string {
    return this.raw;
  }

  setText(text: string): this {
    if (text === this.raw && this.parts.length) return this;
    this.raw = text;
    const segments = resourceSegments(text, (icon) => uiImage(icon) !== null);
    const signature = segments.map((s) => (s.kind === 'icon' ? s.icon : 't')).join(',');
    if (signature !== this.signature) this.rebuild(segments, signature);
    else
      segments.forEach((s, i) => {
        if (s.kind === 'text') (this.parts[i] as Phaser.GameObjects.Text).setText(s.text);
      });
    this.layout();
    return this;
  }

  /** Yalnızca yatay köken kullanılır (dikeyde hep ortalı). */
  setOrigin(x: number): this {
    this.alignX = x;
    this.layout();
    return this;
  }

  setColor(color: string): this {
    for (const p of this.parts) if (p instanceof Phaser.GameObjects.Text) p.setColor(color);
    return this;
  }

  private rebuild(segments: Segment[], signature: string): void {
    this.removeAll(true);
    this.signature = signature;
    const px = parseInt(String(this.style.fontSize ?? ''), 10) || DEFAULT_FONT_PX;
    const size = px * ICON.ratio;
    this.parts = segments.map((s) =>
      s.kind === 'text'
        ? this.scene.make
            .text({ x: 0, y: 0, text: s.text, style: this.style }, false)
            .setOrigin(0, 0.5)
        : this.scene.make
            .image({ x: 0, y: 0, key: uiImage(s.icon)! }, false)
            .setDisplaySize(size, size)
            .setOrigin(0, 0.5),
    );
    this.add(this.parts);
  }

  private layout(): void {
    let x = 0;
    const xs = this.parts.map((p, i) => {
      const icon = p instanceof Phaser.GameObjects.Image;
      if (icon && i > 0) x += ICON.gap;
      const at = x;
      x += p.displayWidth + (icon ? ICON.gap : 0);
      return at;
    });
    const shift = -x * this.alignX;
    this.parts.forEach((p, i) => p.setPosition(xs[i]! + shift, 0));
  }
}

/** addLabel'ın ikonlu karşılığı (ortalı, küçük yazı). */
export function addResourceLabel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  color: string,
  fontSize: string,
  fontFamily: string,
): ResourceText {
  return new ResourceText(scene, x, y, text, { fontFamily, fontSize, color, align: 'center' });
}
