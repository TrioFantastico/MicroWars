import Phaser from 'phaser';
import type { FrameUnit, Vec2 } from '@microwars/shared';
import { depthFromScreenY, DepthLayer } from '../iso/depth';
import { Colors, FONT_FAMILY } from '../ui/theme';
import type { ChampionLook } from './championLook';

/** Görsel süreler ve ölçüler (oyun değeri değil). */
const FLASH_MS = 120;
const DEATH_MS = 300;
const DEATH_END_SCALE = 0.3;
const LUNGE_PERIOD_MS = 500;
/** İleri atılma, yarıçapın bu katı kadar. */
const LUNGE_RATIO = 0.5;
const RING_WIDTH = 2;
/** Can çubuğu: genişlik daire çapını aşmaz; ince ve yarı saydam zeminli (kalabalıkta kapatmasın). */
const HP_BAR = { height: 2, gap: 2, backAlpha: 0.45 } as const;
const FONT_RATIO = 1.3;

export interface UnitViewStyle {
  /** Ekran yarıçapı (px). */
  radius: number;
  ring: number;
  look: ChampionLook;
  /** Birimin rakip tarafa doğru ekran yönü (birim vektör). */
  forward: Vec2;
}

/**
 * Tek birimin geçici görünümü: halka (own/enemy) + iç renk + baş harf, hasarlıysa can
 * çubuğu, hasarda beyaz parlama, saldırırken ileri atılma, ölümde küçülüp solma.
 * Nesneler bir kez kurulur, her karede yalnızca güncellenir.
 */
export class UnitView {
  readonly container: Phaser.GameObjects.Container;
  private readonly flash: Phaser.GameObjects.Arc;
  private readonly hpBack: Phaser.GameObjects.Rectangle;
  private readonly hpFill: Phaser.GameObjects.Rectangle;
  private lastHp: number | null = null;
  private flashUntil = 0;
  private dyingSince: number | null = null;

  constructor(
    scene: Phaser.Scene,
    private readonly style: UnitViewStyle,
  ) {
    const r = style.radius;
    const body = scene.add.circle(0, 0, r, style.look.fill).setStrokeStyle(RING_WIDTH, style.ring);
    const initial = scene.add
      .text(0, 0, style.look.initial, {
        fontFamily: FONT_FAMILY,
        fontSize: `${Math.round(r * FONT_RATIO)}px`,
        color: '#1b1f2a',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.flash = scene.add.circle(0, 0, r, Colors.flash).setAlpha(0);
    const barY = -r - HP_BAR.gap;
    const barWidth = r * 2;
    this.hpBack = scene.add
      .rectangle(0, barY, barWidth, HP_BAR.height, Colors.hpBack)
      .setAlpha(HP_BAR.backAlpha);
    this.hpFill = scene.add
      .rectangle(-r, barY, barWidth, HP_BAR.height, style.ring)
      .setOrigin(0, 0.5);
    this.container = scene.add.container(0, 0, [
      body,
      initial,
      this.flash,
      this.hpBack,
      this.hpFill,
    ]);
    this.container.setVisible(false);
  }

  /** Ölüm olayı çizilen tick'e ulaşınca çağrılır. */
  die(now: number): void {
    if (this.dyingSince === null) this.dyingSince = now;
  }

  update(unit: FrameUnit, screen: Vec2, now: number): void {
    const c = this.container;
    if (this.dyingSince !== null || unit.state === 'dead') {
      this.updateDeath(screen, now);
      return;
    }
    c.setVisible(true).setAlpha(1).setScale(1);

    if (this.lastHp !== null && unit.hp < this.lastHp) this.flashUntil = now + FLASH_MS;
    this.lastHp = unit.hp;
    this.flash.setAlpha(Math.max(0, this.flashUntil - now) / FLASH_MS);

    const hurt = unit.hp < unit.maxHp;
    this.hpBack.setVisible(hurt);
    this.hpFill.setVisible(hurt);
    if (hurt) this.hpFill.setScale(Math.max(0, unit.hp / unit.maxHp), 1);

    let x = screen.x;
    let y = screen.y;
    if (unit.state === 'attacking') {
      const phase = (now % LUNGE_PERIOD_MS) / LUNGE_PERIOD_MS;
      const push = Math.max(0, Math.sin(phase * Math.PI * 2)) * this.style.radius * LUNGE_RATIO;
      x += this.style.forward.x * push;
      y += this.style.forward.y * push;
    }
    c.setPosition(x, y);
    c.setDepth(depthFromScreenY(screen.y, DepthLayer.unit));
  }

  private updateDeath(screen: Vec2, now: number): void {
    const c = this.container;
    // Ölüm olayı gelmeden ölü görünen birim (ör. olay kaçtı) doğrudan gizlenir.
    if (this.dyingSince === null) {
      c.setVisible(false);
      return;
    }
    const t = Math.min(1, (now - this.dyingSince) / DEATH_MS);
    if (t >= 1) {
      c.setVisible(false);
      return;
    }
    this.hpBack.setVisible(false);
    this.hpFill.setVisible(false);
    c.setVisible(true)
      .setPosition(screen.x, screen.y)
      .setAlpha(1 - t)
      .setScale(1 - (1 - DEATH_END_SCALE) * t)
      .setDepth(depthFromScreenY(screen.y, DepthLayer.unit));
  }
}
