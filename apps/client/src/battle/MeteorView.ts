import Phaser from 'phaser';
import type { Tick, Vec2 } from '@microwars/shared';
import { depthFromScreenY, DepthLayer } from '../iso/depth';
import { warningProgress } from './abilityTargeting';
import { impactSoon } from './meteorEvent';

/** Görsel sabitler (oyun değeri değil). */
const WARNING = { outlineWidth: 2, outlineAlpha: 0.9, fillAlpha: 0.35 } as const;
/** Taş, uyarının son bu kadar tick'inde düşer; çarpma anında yere değer. */
const STONE_FALL_TICKS = 8;
const STONE = { height: 260, radius: 9, color: 0x5a4636, rim: 0xff9a3c } as const;
const BLAST = { durationMs: 450, scale: 1.6, color: 0xffb347, width: 4 } as const;

interface Warning {
  /** Aynı meteorun cast ve impact olaylarını eşler (takım + dünya noktası). */
  key: string;
  castTick: Tick;
  screen: Vec2;
  rx: number;
  ry: number;
  color: number;
  graphics: Phaser.GameObjects.Graphics;
  stone: Phaser.GameObjects.Arc;
  /** Çarpma öncesi bildirimi verildi mi. */
  warned: boolean;
}

/**
 * Meteor efektleri: 'cast' olayında uyarı dairesi (çizilen tick'e göre delay boyunca dolar,
 * son anda taş düşer), 'impact'te patlama halkası + ana kamera sarsıntısı (UI ayrı kamerada).
 * Hasar hesaplamaz; yalnızca olaylardan oynar.
 */
export class MeteorView {
  private readonly warnings: Warning[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    /** Yeni nesneleri UI kamerasından gizler. */
    private readonly hideFromUi: (obj: Phaser.GameObjects.GameObject) => void,
    private readonly delayTicks: number,
    /** Çarpmaya leadTicks kala bir kez (ses kısma için). */
    private readonly impactLead: { ticks: number; onSoon: () => void } | null = null,
  ) {}

  cast(
    key: string,
    castTick: Tick,
    screen: Vec2,
    radii: { rx: number; ry: number },
    color: number,
  ): void {
    const graphics = this.scene.add
      .graphics()
      .setDepth(depthFromScreenY(screen.y, DepthLayer.ground));
    const stone = this.scene.add
      .circle(screen.x, screen.y - STONE.height, STONE.radius, STONE.color)
      .setStrokeStyle(2, STONE.rim)
      .setDepth(depthFromScreenY(screen.y, DepthLayer.effect))
      .setVisible(false);
    this.hideFromUi(graphics);
    this.hideFromUi(stone);
    this.warnings.push({ key, castTick, screen, ...radii, color, graphics, stone, warned: false });
  }

  /** Çarpma: aynı anahtarlı en eski uyarı kalkar, patlama halkası (sarsıntı ve diğerleri HitEffects'te). */
  impact(key: string, screen: Vec2, radii: { rx: number; ry: number }, color: number): void {
    const i = this.warnings.findIndex((w) => w.key === key);
    if (i >= 0) this.destroyWarning(this.warnings.splice(i, 1)[0]!);
    const ring = this.scene.add
      .ellipse(screen.x, screen.y, radii.rx * 2, radii.ry * 2)
      .setStrokeStyle(BLAST.width, BLAST.color)
      .setFillStyle(color, WARNING.fillAlpha)
      .setDepth(depthFromScreenY(screen.y, DepthLayer.effect));
    this.hideFromUi(ring);
    this.scene.tweens.add({
      targets: ring,
      scale: BLAST.scale,
      alpha: 0,
      duration: BLAST.durationMs,
      onComplete: () => ring.destroy(),
    });
  }

  update(renderTick: number): void {
    for (const w of this.warnings) {
      const lead = this.impactLead;
      if (lead && !w.warned && impactSoon(renderTick, w.castTick, this.delayTicks, lead.ticks)) {
        w.warned = true;
        lead.onSoon();
      }
      const progress = warningProgress(renderTick, w.castTick, this.delayTicks);
      const g = w.graphics;
      g.clear();
      g.fillStyle(w.color, WARNING.fillAlpha);
      g.fillEllipse(w.screen.x, w.screen.y, w.rx * 2 * progress, w.ry * 2 * progress);
      g.lineStyle(WARNING.outlineWidth, w.color, WARNING.outlineAlpha);
      g.strokeEllipse(w.screen.x, w.screen.y, w.rx * 2, w.ry * 2);

      const fall = warningProgress(
        renderTick,
        w.castTick + this.delayTicks - STONE_FALL_TICKS,
        STONE_FALL_TICKS,
      );
      w.stone.setVisible(fall > 0);
      w.stone.setY(w.screen.y - STONE.height * (1 - fall));
    }
  }

  destroy(): void {
    for (const w of this.warnings) this.destroyWarning(w);
    this.warnings.length = 0;
  }

  private destroyWarning(w: Warning): void {
    w.graphics.destroy();
    w.stone.destroy();
  }
}
