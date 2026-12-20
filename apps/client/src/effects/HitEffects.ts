import Phaser from 'phaser';
import type { Vec2 } from '@microwars/shared';
import { depthFromScreenY, DepthLayer } from '../iso/depth';
import { Pool } from './pool';

/** Görsel sabitler (oyun değeri değil). Üst sınırlar kalabalıkta kare düşmesini önler. */
const SPARK = { cap: 24, ms: 140, arm: 7, width: 2, color: 0xfff1a8, dy: -14 } as const;
const RING = { cap: 12, ms: 380, width: 3, color: 0xc77dff, startScale: 0.25 } as const;
const DUST = { cap: 32, ms: 480, rx: 12, ry: 6, color: 0x9c8a6a, alpha: 0.7, rise: 10 } as const;
const CLOUD = { puffs: 7, spread: 26, scale: 2.2, ms: 750 } as const;
const ARROW = { cap: 16, ms: 140, width: 2, head: 6, color: 0xf2e6c8, dy: -12 } as const;
const SHAKE = { ms: 180, intensity: 0.004 } as const;

type Hide = (obj: Phaser.GameObjects.GameObject) => void;

/**
 * Vuruş efektleri (nesne havuzlu): yakın vuruşta kıvılcım, büyücüde halka, ölümde toz,
 * bina yıkılınca toz bulutu + hafif sarsıntı, okçu atışında kısa iz. Yalnızca kare ve
 * olaylardan çağrılır; hesap yapmaz. Havuz doluysa efekt atlanır.
 */
export class HitEffects {
  private readonly sparks: Pool<Phaser.GameObjects.Graphics>;
  private readonly rings: Pool<Phaser.GameObjects.Ellipse>;
  private readonly dusts: Pool<Phaser.GameObjects.Ellipse>;
  private readonly arrows: Pool<Phaser.GameObjects.Graphics>;

  constructor(
    private readonly scene: Phaser.Scene,
    hideFromUi: Hide = () => undefined,
  ) {
    const hidden = <T extends Phaser.GameObjects.GameObject & { setVisible(v: boolean): T }>(
      obj: T,
    ): T => {
      hideFromUi(obj);
      return obj.setVisible(false);
    };
    this.sparks = new Pool(() => hidden(this.drawSpark(scene.add.graphics())), SPARK.cap);
    this.rings = new Pool(
      () => hidden(scene.add.ellipse(0, 0, 2, 2).setStrokeStyle(RING.width, RING.color, 1)),
      RING.cap,
    );
    this.dusts = new Pool(
      () => hidden(scene.add.ellipse(0, 0, DUST.rx * 2, DUST.ry * 2, DUST.color, DUST.alpha)),
      DUST.cap,
    );
    this.arrows = new Pool(() => hidden(scene.add.graphics()), ARROW.cap);
  }

  /** Yakın vuruş: hedefin gövdesinde kısa yıldız. */
  spark(at: Vec2): void {
    const g = this.sparks.acquire();
    if (!g) return;
    this.show(g, at.x, at.y + SPARK.dy, at.y)
      .setScale(0.6)
      .setAlpha(1);
    g.rotation = Math.random() * Math.PI;
    this.scene.tweens.add({
      targets: g,
      scale: 1.3,
      alpha: 0,
      duration: SPARK.ms,
      onComplete: () => this.hide(this.sparks, g),
    });
  }

  /** Büyücü vuruşu: hedefte genişleyen halka (alan yarıçapı ekranda). */
  ring(at: Vec2, rx: number, ry: number): void {
    const e = this.rings.acquire();
    if (!e) return;
    e.setSize(rx * 2, ry * 2);
    this.show(e, at.x, at.y, at.y).setScale(RING.startScale).setAlpha(1);
    this.scene.tweens.add({
      targets: e,
      scale: 1,
      alpha: 0,
      duration: RING.ms,
      onComplete: () => this.hide(this.rings, e),
    });
  }

  /** Ölüm: ayakta küçük toz. */
  dust(at: Vec2, scale = 1, ms: number = DUST.ms): void {
    const e = this.dusts.acquire();
    if (!e) return;
    this.show(e, at.x, at.y, at.y)
      .setScale(scale * 0.5)
      .setAlpha(DUST.alpha);
    this.scene.tweens.add({
      targets: e,
      scale: scale * 1.4,
      y: at.y - DUST.rise * scale,
      alpha: 0,
      duration: ms,
      onComplete: () => this.hide(this.dusts, e),
    });
  }

  /** Bina yıkıldı: tabanda toz bulutu + ana kamerada hafif sarsıntı. */
  collapse(at: Vec2): void {
    for (let i = 0; i < CLOUD.puffs; i++) {
      const a = (i / CLOUD.puffs) * Math.PI * 2;
      const r = CLOUD.spread * (0.4 + Math.random() * 0.6);
      this.dust(
        { x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r * 0.5 },
        CLOUD.scale,
        CLOUD.ms,
      );
    }
    this.scene.cameras.main.shake(SHAKE.ms, SHAKE.intensity);
  }

  /** Okçu atışı: kaynaktan hedefe kısa iz (yalnızca kaynağı ve hedefi belli olayda). */
  arrow(from: Vec2, to: Vec2): void {
    const g = this.arrows.acquire();
    if (!g) return;
    const ax = from.x;
    const ay = from.y + ARROW.dy;
    const bx = to.x;
    const by = to.y + ARROW.dy;
    const angle = Math.atan2(by - ay, bx - ax);
    g.clear().lineStyle(ARROW.width, ARROW.color, 1);
    g.lineBetween(ax, ay, bx, by);
    g.lineBetween(
      bx,
      by,
      bx - Math.cos(angle - 0.5) * ARROW.head,
      by - Math.sin(angle - 0.5) * ARROW.head,
    );
    g.lineBetween(
      bx,
      by,
      bx - Math.cos(angle + 0.5) * ARROW.head,
      by - Math.sin(angle + 0.5) * ARROW.head,
    );
    this.show(g, 0, 0, Math.max(from.y, to.y)).setAlpha(1);
    this.scene.tweens.add({
      targets: g,
      alpha: 0,
      duration: ARROW.ms,
      onComplete: () => this.hide(this.arrows, g),
    });
  }

  private drawSpark(g: Phaser.GameObjects.Graphics): Phaser.GameObjects.Graphics {
    g.lineStyle(SPARK.width, SPARK.color, 1);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI;
      g.lineBetween(
        -Math.cos(a) * SPARK.arm,
        -Math.sin(a) * SPARK.arm,
        Math.cos(a) * SPARK.arm,
        Math.sin(a) * SPARK.arm,
      );
    }
    return g;
  }

  private show<T extends Phaser.GameObjects.Graphics | Phaser.GameObjects.Ellipse>(
    obj: T,
    x: number,
    y: number,
    depthY: number,
  ): T {
    obj.setPosition(x, y).setDepth(depthFromScreenY(depthY, DepthLayer.effect)).setVisible(true);
    return obj;
  }

  private hide<T extends Phaser.GameObjects.Graphics | Phaser.GameObjects.Ellipse>(
    pool: Pool<T>,
    obj: T,
  ): void {
    if (!obj.active) return;
    obj.setVisible(false);
    pool.release(obj);
  }
}
