import Phaser from 'phaser';
import {
  balance,
  type FrameStructure,
  type StructureSize,
  type StructureTypeId,
  type Vec2,
} from '@microwars/shared';
import type { IsoConfig } from '../iso/projection';
import { depthFromScreenY, DepthLayer } from '../iso/depth';
import { STRUCTURE_ORIGIN, structureFrame } from '../sprites/structureAtlas';
import { structureSprite, type StructureSprite } from '../sprites/structureSprites';
import { Colors, mixColor } from '../ui/theme';
import {
  footprintCorners,
  structureSpriteScale,
  villageToScreen,
  type VillageSize,
} from './projection';

/** Görsel ölçüler ve süreler (oyun değeri değil). */
const FLASH_MS = 120;
const FLASH_ALPHA = 0.7;
/** Yedek kutunun yüksekliği, taban genişliğinin bu katı. */
const BOX_HEIGHT_RATIO = 0.35;
const BOX_SIDE_DARKEN = 0.3;
const BOX_LINE_ALPHA = 0.6;
/** Yedek kutuda setTint renginin karışım oranı. */
const BOX_TINT = 0.6;
const HP_BAR = { widthRatio: 0.5, height: 4, gap: 4, backAlpha: 0.6 } as const;
/** Atış izinin çıktığı nokta: görsel yüksekliğinin bu oranı kadar yukarıda. */
const MUZZLE_RATIO = 0.6;

/** Yapının balance'taki taban boyutu (bina veya savunma); bilinmeyen tür 1x1. */
export function structureSizeOf(type: StructureTypeId): StructureSize {
  return balance.buildings[type]?.size ?? balance.defenses[type]?.size ?? { w: 1, h: 1 };
}

const isDefense = (type: StructureTypeId): boolean => balance.defenses[type] !== undefined;

/**
 * Köydeki tek yapı: sprite (intact / destroyed / attack) ya da renkli kutu. Taban merkezi
 * kapsayıcının konumudur; derinlik ekranY'den, birimlerle aynı katmanda sıralanır.
 */
export class StructureView {
  readonly container: Phaser.GameObjects.Container;
  /** Ekranda taban merkezi. */
  base: Vec2;
  private readonly sprite: StructureSprite | undefined;
  private readonly body: Phaser.GameObjects.Sprite | null = null;
  private readonly flash: Phaser.GameObjects.Sprite | null = null;
  private readonly box: Phaser.GameObjects.Graphics | null = null;
  private readonly hpBack: Phaser.GameObjects.Rectangle;
  private readonly hpFill: Phaser.GameObjects.Rectangle;
  private readonly hpWidth: number;
  private readonly height: number;
  private readonly corners: Vec2[];
  /** Görselin tabana göre köşeleri (sprite karesi ya da kutu); tutma alanı için. */
  private readonly outlinePoints: Vec2[];
  private lastHp: number | null = null;
  private flashUntil = 0;
  private destroyed = false;
  private tint: number | null = null;

  constructor(
    scene: Phaser.Scene,
    readonly id: string,
    readonly type: StructureTypeId,
    center: Vec2,
    village: VillageSize,
    iso: IsoConfig,
  ) {
    const size = structureSizeOf(type);
    this.base = villageToScreen(center, village, iso);
    this.corners = footprintCorners(center, size, village, iso).map((c) => ({
      x: c.x - this.base.x,
      y: c.y - this.base.y,
    }));
    const footWidth = (size.w + size.h) * iso.halfTileWidth;
    const children: Phaser.GameObjects.GameObject[] = [];
    this.sprite = structureSprite(type);
    if (this.sprite) {
      const scale = structureSpriteScale(iso);
      const make = () =>
        scene.add
          .sprite(0, 0, this.sprite!.texture, structureFrame('intact'))
          .setOrigin(STRUCTURE_ORIGIN.x, STRUCTURE_ORIGIN.y)
          .setScale(scale);
      this.body = make();
      this.flash = make().setTint(Colors.flash).setTintMode(Phaser.TintModes.FILL).setAlpha(0);
      children.push(this.body, this.flash);
      const side = this.sprite.atlas.frameSize * scale;
      this.height = side * STRUCTURE_ORIGIN.y;
      const left = -side * STRUCTURE_ORIGIN.x;
      this.outlinePoints = [
        { x: left, y: -this.height },
        { x: left + side, y: side - this.height },
      ];
    } else {
      this.box = scene.add.graphics();
      children.push(this.box);
      this.height = footWidth * BOX_HEIGHT_RATIO;
      this.outlinePoints = this.corners.flatMap((c) => [c, { x: c.x, y: c.y - this.height }]);
    }
    this.hpWidth = footWidth * HP_BAR.widthRatio;
    const barY = -this.height - HP_BAR.gap;
    this.hpBack = scene.add
      .rectangle(0, barY, this.hpWidth, HP_BAR.height, Colors.hpBack)
      .setAlpha(HP_BAR.backAlpha);
    this.hpFill = scene.add
      .rectangle(-this.hpWidth / 2, barY, this.hpWidth, HP_BAR.height, Colors.structureHp)
      .setOrigin(0, 0.5);
    children.push(this.hpBack, this.hpFill);
    this.container = scene.add
      .container(this.base.x, this.base.y, children)
      .setDepth(depthFromScreenY(this.base.y, DepthLayer.unit));
    this.drawBox();
    this.setHpVisible(false);
  }

  /** Atış izinin çıkış noktası (ekran). */
  get muzzle(): Vec2 {
    return { x: this.base.x, y: this.base.y - this.height * MUZZLE_RATIO };
  }

  /** Görselin ekrandaki köşe noktaları (sprite karesi ya da kutu). */
  get outline(): Vec2[] {
    return this.outlinePoints.map((p) => ({ x: this.base.x + p.x, y: this.base.y + p.y }));
  }

  /** Gösterilen sprite karesi (doku, kare adı, kenar pikseli); sprite yoksa null. */
  get spriteFrame(): { key: string; frame: string; frameSize: number } | null {
    if (!this.sprite || !this.body) return null;
    return {
      key: this.sprite.texture,
      frame: this.body.frame.name,
      frameSize: this.sprite.atlas.frameSize,
    };
  }

  /** Görselin çizim derinliği (öndeki yapı yüksek). */
  get depth(): number {
    return this.container.depth;
  }

  /** Karedeki durum: can çubuğu, yıkılma görseli, hasarda parlama. */
  update(s: FrameStructure, now: number): void {
    if (this.lastHp !== null && s.hp < this.lastHp) this.flashUntil = now + FLASH_MS;
    this.lastHp = s.hp;
    if (s.destroyed !== this.destroyed) {
      this.destroyed = s.destroyed;
      this.body?.stop().setFrame(structureFrame(this.destroyed ? 'destroyed' : 'intact'));
      this.drawBox();
    }
    const ratio = s.maxHp > 0 ? Math.max(0, Math.min(1, s.hp / s.maxHp)) : 0;
    this.hpFill.setScale(ratio, 1);
    this.setHpVisible(!s.destroyed && s.hp < s.maxHp);
    const flashing = now < this.flashUntil && !this.destroyed;
    if (this.flash) {
      this.flash.setFrame(this.body!.frame.name).setAlpha(flashing ? FLASH_ALPHA : 0);
    } else if (this.box) {
      this.box.setAlpha(flashing ? FLASH_ALPHA : 1);
    }
  }

  /** Atış animasyonu (varsa); bitince sağlam kareye döner. */
  playAttack(): void {
    const anim = this.sprite?.attackAnim;
    if (!anim || !this.body || this.destroyed) return;
    this.body.play(anim);
    this.body.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
      if (!this.destroyed) this.body?.setFrame(structureFrame('intact'));
    });
  }

  /** Köy ekranı: tabanı yeni ekran noktasına taşır (izdüşüm afin, köşeler aynı kalır). */
  moveTo(base: Vec2): void {
    this.base = base;
    this.container.setPosition(base.x, base.y).setDepth(depthFromScreenY(base.y, DepthLayer.unit));
  }

  /** Köy ekranı: renk tonu (ör. geçersiz konum); null kaldırır. */
  setTint(color: number | null): void {
    if (color === this.tint) return;
    this.tint = color;
    if (this.body) {
      if (color === null) this.body.clearTint();
      else this.body.setTint(color);
    }
    this.drawBox();
  }

  destroy(): void {
    this.container.destroy();
  }

  private setHpVisible(visible: boolean): void {
    this.hpBack.setVisible(visible);
    this.hpFill.setVisible(visible);
  }

  /** Sprite yoksa: taban elması + yükseltilmiş kutu; yıkılınca düz yıkıntı. */
  private drawBox(): void {
    const g = this.box;
    if (!g) return;
    g.clear();
    const [a, b, c, d] = this.corners as [Vec2, Vec2, Vec2, Vec2];
    const poly = (pts: Vec2[], color: number) => {
      g.fillStyle(color, 1);
      g.lineStyle(1, Colors.tileLine, BOX_LINE_ALPHA);
      g.beginPath();
      pts.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
      g.closePath();
      g.fillPath();
      g.strokePath();
    };
    if (this.destroyed) {
      poly([a, b, c, d], Colors.rubble);
      return;
    }
    const own = isDefense(this.type) ? Colors.structureDefense : Colors.structureBuilding;
    const color = this.tint === null ? own : mixColor(own, this.tint, BOX_TINT);
    const side = mixColor(color, 0x000000, BOX_SIDE_DARKEN);
    const up = (p: Vec2) => ({ x: p.x, y: p.y - this.height });
    // Ekranda öndeki iki yüz: en alttaki köşeye değen kenarlar.
    const pts = [a, b, c, d];
    const bottom = pts.reduce((m, p, i) => (p.y > pts[m]!.y ? i : m), 0);
    const prev = pts[(bottom + 3) % 4]!;
    const low = pts[bottom]!;
    const next = pts[(bottom + 1) % 4]!;
    poly([prev, low, up(low), up(prev)], side);
    poly([low, next, up(next), up(low)], side);
    poly(pts.map(up), color);
  }
}
