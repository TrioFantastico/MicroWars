import Phaser from 'phaser';
import type { Vec2 } from '@microwars/shared';
import { depthFromScreenY, DepthLayer } from '../iso/depth';
import {
  ARROW_FRAME,
  EFFECTS_TEXTURE,
  effectAnimKey,
  type EffectAnim,
} from '../sprites/effectAtlas';
import { effectAtlas } from '../sprites/effectSprites';
import { arcHeight, FLIGHT, flightAt, orbFlightMs } from './flight';
import { COLLAPSE_FX, METEOR_FX } from './impactConfig';
import { Pool } from './pool';
import { prefersReducedMotion } from './shake';
import type { Shaker } from './Shaker';

/** Görsel sabitler (oyun değeri değil). Üst sınırlar kalabalıkta kare düşmesini önler. */
const SPARK = { cap: 24, ms: 140, arm: 7, width: 2, color: 0xfff1a8, dy: -14 } as const;
const RING = { cap: 12, ms: 380, width: 3, color: 0x5cb8ff, startScale: 0.25 } as const;
const DUST = { cap: 32, ms: 480, rx: 12, ry: 6, color: 0x9c8a6a, alpha: 0.7, rise: 10 } as const;
const STONE_CAP = 24;
const ARROW = { cap: 16, ms: 140, width: 2, head: 6, color: 0xf2e6c8, dy: -12 } as const;
/** Atlaslı mermiler: aynı anda en fazla uçan, iz ve varış efekti. */
const BOLT = { cap: 32, trailAlpha: 0.7, trailScale: 0.6 } as const;
const HIT_SPARK_CAP = 32;

export type ProjectileKind = 'arrow' | 'orb';

type Pooled = Phaser.GameObjects.Graphics | Phaser.GameObjects.Shape | Phaser.GameObjects.Sprite;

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
  private readonly stones: Pool<Phaser.GameObjects.Arc>;
  private readonly bolts: Pool<Phaser.GameObjects.Sprite>;
  private readonly trails: Pool<Phaser.GameObjects.Sprite>;
  private readonly hitSparks: Pool<Phaser.GameObjects.Sprite>;
  private flashRect: Phaser.GameObjects.Rectangle | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly shaker: Shaker,
    private readonly hideFromUi: Hide = () => undefined,
    /** Parlamanın derinliği: arena nesnelerinin üstü, UI'ın altı. */
    private readonly flashDepth = Number.MAX_SAFE_INTEGER,
  ) {
    const hidden = <T extends Pooled>(obj: T): T => {
      hideFromUi(obj);
      obj.setVisible(false);
      return obj;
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
    this.stones = new Pool(
      () => hidden(scene.add.circle(0, 0, METEOR_FX.stones.radius, METEOR_FX.stones.color)),
      STONE_CAP,
    );
    const sprite = () => hidden(scene.add.sprite(0, 0, EFFECTS_TEXTURE, ARROW_FRAME));
    this.bolts = new Pool(sprite, BOLT.cap);
    this.trails = new Pool(() => sprite().setOrigin(1, 0.5), BOLT.cap);
    this.hitSparks = new Pool(sprite, HIT_SPARK_CAP);
  }

  /**
   * Ok / büyü topu (efekt atlası varsa): kaynaktan hedefe uçar ve uçuş yönüne döner.
   * Ok: FLIGHT.ms, hafif yay, arkasında iz, varınca hit_spark. Büyü: blue_fireball (izi
   * karesinde), düz çizgi, mesafeye göre süre, varınca blue_burst. Sonra onArrive.
   * Atlas yoksa false (çağıran eski efekte döner). fromDy: kaynağın gövde yüksekliği.
   */
  projectile(
    kind: ProjectileKind,
    from: Vec2,
    to: Vec2,
    onArrive?: () => void,
    fromDy: number = FLIGHT.bodyDy,
  ): boolean {
    if (!effectAtlas()) return false;
    const body = this.bolts.acquire();
    if (!body) {
      onArrive?.();
      return true;
    }
    const orb = kind === 'orb';
    const trail = orb ? null : this.trails.acquire();
    const a = { x: from.x, y: from.y + fromDy };
    const b = { x: to.x, y: to.y + FLIGHT.bodyDy };
    const height = orb ? 0 : arcHeight(a, b);
    const depthY = Math.max(from.y, to.y);
    if (orb) body.play(effectAnimKey('blue_fireball'));
    else body.stop().setFrame(ARROW_FRAME);
    this.show(body, a.x, a.y, depthY).setScale(FLIGHT.scale).setAlpha(1);
    if (trail) {
      trail.play(effectAnimKey('arrow_trail'));
      this.show(trail, a.x, a.y, depthY)
        .setScale(FLIGHT.scale * BOLT.trailScale)
        .setAlpha(BOLT.trailAlpha);
    }
    this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: orb ? orbFlightMs(a, b) : FLIGHT.ms,
      onUpdate: (tw) => {
        const p = flightAt(a, b, tw.getValue() ?? 0, height);
        body.setPosition(p.x, p.y).setRotation(p.angle);
        trail?.setPosition(p.x, p.y).setRotation(p.angle);
      },
      onComplete: () => {
        body.stop();
        this.hide(this.bolts, body);
        if (trail) {
          trail.stop();
          this.hide(this.trails, trail);
        }
        this.impact(orb ? 'blue_burst' : 'hit_spark', b, depthY);
        onArrive?.();
      },
    });
    return true;
  }

  /** Varışta atlasın vuruş animasyonu (bir kez). */
  private impact(anim: EffectAnim, at: Vec2, depthY: number): void {
    const s = this.hitSparks.acquire();
    if (!s) return;
    this.show(s, at.x, at.y, depthY).setScale(FLIGHT.scale).setAlpha(1).setRotation(0);
    s.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => this.hide(this.hitSparks, s));
    s.play(effectAnimKey(anim));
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

  /** Bina yıkıldı: tabanda boyutla büyüyen toz bulutu + kısa sarsıntı. intensity 0-1. */
  collapse(at: Vec2, intensity: number): void {
    const { cloud, shake } = COLLAPSE_FX;
    const lerp = (a: number, b: number) => a + (b - a) * intensity;
    const puffs = Math.round(lerp(cloud.minPuffs, cloud.maxPuffs));
    const spread = lerp(cloud.minSpread, cloud.maxSpread);
    this.cloud(at, puffs, spread, cloud.scale * (0.6 + 0.4 * intensity), cloud.ms);
    this.shaker.shake(shake.ms, lerp(shake.minPx, shake.maxPx));
  }

  /** Meteor çarpması: şok halkası, toz, savrulan taşlar, yanık izi, parlama ve sarsıntı. */
  meteorImpact(at: Vec2, rx: number, ry: number): void {
    const { shock, dust, stones, scorch, shake } = METEOR_FX;
    this.scorch(at, rx * scorch.scale, ry * scorch.scale);
    const ring = this.scene.add
      .ellipse(at.x, at.y, rx * 2, ry * 2)
      .setStrokeStyle(shock.width, shock.color, 1)
      .setDepth(depthFromScreenY(at.y, DepthLayer.effect))
      .setScale(0.3);
    this.hideFromUi(ring);
    this.scene.tweens.add({
      targets: ring,
      scale: shock.endScale,
      alpha: 0,
      duration: shock.ms,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    this.cloud(at, dust.puffs, rx * dust.spread, dust.scale, dust.ms);
    for (let i = 0; i < stones.count; i++) this.stone(at, rx, ry, i / stones.count);
    this.flash();
    this.shaker.shake(shake.ms, shake.px);
  }

  /** Kısa beyaz parlama (hareketi azalt açıksa yok). */
  flash(): void {
    if (prefersReducedMotion()) return;
    const { flash } = METEOR_FX;
    const cam = this.scene.cameras.main;
    if (!this.flashRect) {
      this.flashRect = this.scene.add
        .rectangle(0, 0, 1, 1, flash.color, 1)
        .setOrigin(0)
        .setDepth(this.flashDepth)
        .setVisible(false);
      this.hideFromUi(this.flashRect);
    }
    const view = cam.worldView;
    const pad = Math.max(view.width, view.height);
    const rect = this.flashRect
      .setPosition(view.x - pad, view.y - pad)
      .setSize(view.width + pad * 2, view.height + pad * 2)
      .setAlpha(flash.alpha)
      .setVisible(true);
    this.scene.tweens.killTweensOf(rect);
    this.scene.tweens.add({
      targets: rect,
      alpha: 0,
      duration: flash.ms,
      onComplete: () => rect.setVisible(false),
    });
  }

  private cloud(at: Vec2, puffs: number, spread: number, scale: number, ms: number): void {
    for (let i = 0; i < puffs; i++) {
      const a = (i / puffs) * Math.PI * 2 + Math.random() * 0.5;
      const r = spread * (0.4 + Math.random() * 0.6);
      this.dust({ x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r * 0.5 }, scale, ms);
    }
  }

  private stone(at: Vec2, rx: number, ry: number, t: number): void {
    const s = this.stones.acquire();
    if (!s) return;
    const { stones } = METEOR_FX;
    const a = t * Math.PI * 2 + Math.random() * 0.6;
    const dist = stones.distance * (0.5 + Math.random() * 0.5);
    const tx = at.x + Math.cos(a) * rx * dist;
    const ty = at.y + Math.sin(a) * ry * dist;
    this.show(s, at.x, at.y, ty)
      .setAlpha(1)
      .setScale(0.7 + Math.random() * 0.6);
    // Yatayda doğrusal, dikeyde yukarı kalkıp düşen yay.
    this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: stones.ms,
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 0;
        s.setPosition(
          at.x + (tx - at.x) * k,
          at.y + (ty - at.y) * k - Math.sin(k * Math.PI) * stones.height,
        );
        s.setAlpha(1 - Math.max(0, k - 0.7) / 0.3);
      },
      onComplete: () => this.hide(this.stones, s),
    });
  }

  private scorch(at: Vec2, rx: number, ry: number): void {
    const { scorch } = METEOR_FX;
    const e = this.scene.add
      .ellipse(at.x, at.y, rx * 2, ry * 2, scorch.color, scorch.alpha)
      .setDepth(depthFromScreenY(at.y, DepthLayer.ground) + 1);
    this.hideFromUi(e);
    this.scene.tweens.add({
      targets: e,
      alpha: 0,
      delay: scorch.ms - scorch.fadeMs,
      duration: scorch.fadeMs,
      onComplete: () => e.destroy(),
    });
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

  private show<T extends Pooled>(obj: T, x: number, y: number, depthY: number): T {
    obj.setPosition(x, y).setDepth(depthFromScreenY(depthY, DepthLayer.effect)).setVisible(true);
    return obj;
  }

  private hide<T extends Pooled>(pool: Pool<T>, obj: T): void {
    if (!obj.active) return;
    obj.setVisible(false);
    pool.release(obj);
  }
}
