import Phaser from 'phaser';
import type { FrameUnit, Vec2 } from '@microwars/shared';
import { depthFromScreenY, DepthLayer } from '../iso/depth';
import { ANIM_FOR_STATE, animKey, SPRITE_ORIGIN, type AnimName } from '../sprites/atlas';
import {
  animDurationMs,
  SHADOW_TEXTURE,
  SPRITE_SCALE,
  type ChampionSprite,
} from '../sprites/championSprites';
import { ARENA_BOX } from '../iso/projection';
import {
  createFacing,
  drawnFacing,
  trackFacing,
  type Facing,
  type FacingState,
} from '../sprites/facing';
import { ANIM_CUES, cueFrame } from '../audio/championSounds';
import { Colors, FONT_FAMILY } from '../ui/theme';
import { CastCycle } from './castCycle';
import type { ChampionLook } from './championLook';
import { animStartFrame, brightnessTint, depthShade, idBrightness, scaleColor } from './unitLook';

/** Görsel süreler ve ölçüler (oyun değeri değil). */
const FLASH_MS = 120;
const DEATH_MS = 300;
const DEATH_END_SCALE = 0.3;
/** Sprite'lı birimde ölüm animasyonu bittikten sonraki solma. */
const SPRITE_FADE_MS = 400;
const LUNGE_PERIOD_MS = 500;
/** İleri atılma, yarıçapın bu katı kadar. */
const LUNGE_RATIO = 0.5;
const RING_WIDTH = 2;
/**
 * Sprite'lı birimin ayağı: koyu yumuşak gölge (elipsten geniş) + own/enemy renginde belirgin
 * halka (hafif dolgu; kalabalıkta leke olmasın diye düşük).
 */
const FEET = { stroke: 2, fillAlpha: 0.12, shadowScale: 1.35 } as const;
/** Gölgelendirme bu adımlarla yuvarlanır; tint yalnızca değişince güncellenir. */
const SHADE_STEP = 0.01;
/** Can çubuğu: genişlik daire çapını aşmaz; ince ve yarı saydam zeminli (kalabalıkta kapatmasın). */
const HP_BAR = { height: 2, gap: 2, backAlpha: 0.45 } as const;
const FONT_RATIO = 1.3;
/** Sprite'sız (daire) birimde adım aralığı (ms); saldırı tetiği atılma döngüsünün tepesinde. */
const CIRCLE_STEP_MS = 300;

/** Animasyondan ses tetiği: saldırının atış/vuruş karesi, yürümenin yere basma karesi. */
export type UnitCue = 'attack' | 'step';

export interface UnitViewStyle {
  /** Ekran yarıçapı (px). */
  radius: number;
  /** Ayak elipsinin ekran yarı eksenleri (px). */
  feet: { rx: number; ry: number };
  ring: number;
  look: ChampionLook;
  /** Birimin rakip tarafa doğru ekran yönü (birim vektör; yalnızca daire görünümü). */
  forward: Vec2;
  /** Şampiyonun sprite'ı; yoksa daire görünümü. */
  sprite?: ChampionSprite;
  /** Sprite'lı birimin başlangıç yönü. */
  initialFacing: Facing;
  /** Birim id'si: sabit parlaklık farkı ve animasyon başlangıç karesi. */
  id: number;
  /** Alan hasarlı birimde (büyücü) saldırı aralığı: animasyon yalnız gerçek atışta oynar. */
  castIntervalMs?: number;
  /** Ses tetikleri (yalnızca görünür birimde, animasyon karesinden). */
  onCue?: (cue: UnitCue) => void;
}

interface SpriteParts {
  data: ChampionSprite;
  body: Phaser.GameObjects.Sprite;
  mask: Phaser.GameObjects.Sprite | null;
  flash: Phaser.GameObjects.Sprite;
  facing: FacingState;
  anim: AnimName | null;
  deathMs: number;
  /** id'ye göre sabit parlaklık çarpanı. */
  brightness: number;
  /** Son uygulanan derinlik gölgesi (yuvarlanmış). */
  shade: number | null;
}

/**
 * Tek birimin görünümü. Sprite varsa: ayak elipsi (own/enemy), animasyonlu sprite, üstte takım
 * renginde maske, başın üstünde can çubuğu, hasarda beyaz parlama, ölümde death bir kez + solma.
 * Sprite yoksa geçici daire görünümü. Nesneler bir kez kurulur, her karede yalnızca güncellenir.
 */
export class UnitView {
  readonly container: Phaser.GameObjects.Container;
  private readonly circleFlash: Phaser.GameObjects.Arc | null = null;
  private readonly parts: SpriteParts | null = null;
  private readonly hpBack: Phaser.GameObjects.Rectangle;
  private readonly hpFill: Phaser.GameObjects.Rectangle;
  private lastHp: number | null = null;
  private flashUntil = 0;
  private flashHeldUntil = 0;
  private readonly cast: CastCycle | null = null;
  private castStartedAt: number | null = null;
  private dyingSince: number | null = null;
  /** Daire görünümünde son tetiklenen döngü (saldırı) ve adım dilimi. */
  private circleCycle = { attack: -1, step: -1 };

  constructor(
    scene: Phaser.Scene,
    private readonly style: UnitViewStyle,
  ) {
    const r = style.radius;
    const children: Phaser.GameObjects.GameObject[] = [];
    let barY: number;
    if (style.sprite) {
      this.parts = this.buildSprite(scene, style.sprite, children);
      const { fps, frames } = style.sprite.atlas.anims.attack;
      if (style.castIntervalMs !== undefined)
        this.cast = new CastCycle(
          style.castIntervalMs,
          (cueFrame(frames, ANIM_CUES.attack) / fps) * 1000,
          animDurationMs(style.sprite, 'attack'),
        );
      barY = -style.sprite.atlas.frameSize * SPRITE_ORIGIN.y * SPRITE_SCALE - HP_BAR.gap;
    } else {
      this.circleFlash = this.buildCircle(scene, children);
      barY = -r - HP_BAR.gap;
    }
    const barWidth = r * 2;
    this.hpBack = scene.add
      .rectangle(0, barY, barWidth, HP_BAR.height, Colors.hpBack)
      .setAlpha(HP_BAR.backAlpha);
    this.hpFill = scene.add
      .rectangle(-r, barY, barWidth, HP_BAR.height, style.ring)
      .setOrigin(0, 0.5);
    children.push(this.hpBack, this.hpFill);
    this.container = scene.add.container(0, 0, children);
    this.container.setVisible(false);
  }

  private buildCircle(
    scene: Phaser.Scene,
    children: Phaser.GameObjects.GameObject[],
  ): Phaser.GameObjects.Arc {
    const { radius: r, look, ring } = this.style;
    const body = scene.add.circle(0, 0, r, look.fill).setStrokeStyle(RING_WIDTH, ring);
    const initial = scene.add
      .text(0, 0, look.initial, {
        fontFamily: FONT_FAMILY,
        fontSize: `${Math.round(r * FONT_RATIO)}px`,
        color: '#1b1f2a',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    const flash = scene.add.circle(0, 0, r, Colors.flash).setAlpha(0);
    children.push(body, initial, flash);
    return flash;
  }

  private buildSprite(
    scene: Phaser.Scene,
    data: ChampionSprite,
    children: Phaser.GameObjects.GameObject[],
  ): SpriteParts {
    const { feet, ring } = this.style;
    const shadow = scene.add
      .image(0, 0, SHADOW_TEXTURE)
      .setDisplaySize(feet.rx * 2 * FEET.shadowScale, feet.ry * 2 * FEET.shadowScale);
    const ellipse = scene.add
      .ellipse(0, 0, feet.rx * 2, feet.ry * 2, ring, FEET.fillAlpha)
      .setStrokeStyle(FEET.stroke, ring);
    const make = (texture: string): Phaser.GameObjects.Sprite =>
      scene.add
        .sprite(0, 0, texture)
        .setOrigin(SPRITE_ORIGIN.x, SPRITE_ORIGIN.y)
        .setScale(SPRITE_SCALE);
    const body = make(data.texture);
    // Maske gri tonlu; çarpma tint'i takım rengini gölgesiyle verir.
    const mask = data.mask ? make(data.mask).setTint(ring) : null;
    const flash = make(data.texture)
      .setTint(Colors.flash)
      .setTintMode(Phaser.TintModes.FILL)
      .setVisible(false);
    children.push(shadow, ellipse, body, ...(mask ? [mask] : []), flash);
    this.listenCues(body, data);
    return {
      data,
      body,
      mask,
      flash,
      facing: createFacing(this.style.initialFacing),
      anim: null,
      deathMs: animDurationMs(data, 'death'),
      brightness: idBrightness(this.style.id),
      shade: null,
    };
  }

  /** Atış/vuruş ve yere basma kareleri (ANIM_CUES); kare değişiminde ve animasyon başında. */
  private listenCues(body: Phaser.GameObjects.Sprite, data: ChampionSprite): void {
    const onCue = this.style.onCue;
    if (!onCue) return;
    const attackFrame = cueFrame(data.atlas.anims.attack.frames, ANIM_CUES.attack);
    const walkFrames = new Set(
      ANIM_CUES.steps.map((r) => cueFrame(data.atlas.anims.walk.frames, r)),
    );
    const check = (frameIndex: number) => {
      if (this.dyingSince !== null) return;
      const anim = this.parts?.anim;
      const i = frameIndex - 1;
      if (anim === 'attack' && i === attackFrame) onCue('attack');
      else if (anim === 'walk' && walkFrames.has(i)) onCue('step');
    };
    const onFrame = (_a: unknown, frame: Phaser.Animations.AnimationFrame) => check(frame.index);
    body.on(Phaser.Animations.Events.ANIMATION_UPDATE, onFrame);
    body.on(Phaser.Animations.Events.ANIMATION_START, onFrame);
    body.on(Phaser.Animations.Events.ANIMATION_RESTART, onFrame);
  }

  /** Sprite'sız birimde tetikler zamandan: atılmanın tepesi ve sabit adım aralığı. */
  private circleCues(state: FrameUnit['state'], now: number): void {
    const onCue = this.style.onCue;
    if (!onCue) return;
    if (state === 'attacking') {
      const cycle = Math.floor(now / LUNGE_PERIOD_MS + 1 - ANIM_CUES.attack);
      if (this.circleCycle.attack >= 0 && cycle !== this.circleCycle.attack) onCue('attack');
      this.circleCycle.attack = cycle;
    } else this.circleCycle.attack = -1;
    if (state === 'moving') {
      const step = Math.floor(now / CIRCLE_STEP_MS);
      if (this.circleCycle.step >= 0 && step !== this.circleCycle.step) onCue('step');
      this.circleCycle.step = step;
    } else this.circleCycle.step = -1;
  }

  /** Ölüm olayı çizilen tick'e ulaşınca çağrılır. */
  die(now: number): void {
    if (this.dyingSince !== null) return;
    this.dyingSince = now;
    if (this.parts) this.playAnim(this.parts, 'death');
  }

  /** Beyaz parlamayı (yeniden) başlatır: can düşünce ve büyü topu varınca. Ölende görünmez. */
  flashHit(now: number): void {
    this.flashUntil = now + FLASH_MS;
  }

  /** Büyü topu yolda: can düşüşü bu süre parlatmaz. */
  holdFlash(now: number, ms: number): void {
    this.flashHeldUntil = now + ms;
  }

  /** Büyücünün gerçek atışı (hasar olayı). */
  castNow(now: number): void {
    this.cast?.release(now);
  }

  update(unit: FrameUnit, screen: Vec2, now: number): void {
    const c = this.container;
    if (this.dyingSince !== null || unit.state === 'dead') {
      this.updateDeath(screen, now);
      return;
    }
    c.setVisible(true).setAlpha(1).setScale(1);

    if (this.lastHp !== null && unit.hp < this.lastHp && now >= this.flashHeldUntil)
      this.flashHit(now);
    this.lastHp = unit.hp;
    const flashAlpha = Math.max(0, this.flashUntil - now) / FLASH_MS;

    const hurt = unit.hp < unit.maxHp;
    this.hpBack.setVisible(hurt);
    this.hpFill.setVisible(hurt);
    if (hurt) this.hpFill.setScale(Math.max(0, unit.hp / unit.maxHp), 1);

    let x = screen.x;
    let y = screen.y;
    if (this.parts) {
      const p = this.parts;
      p.facing = trackFacing(p.facing, screen, unit.state === 'moving');
      if (this.cast) this.playCaster(p, this.cast, unit.state, now);
      else this.playAnim(p, ANIM_FOR_STATE[unit.state]);
      p.flash.setVisible(flashAlpha > 0).setAlpha(flashAlpha);
      this.syncOverlays(p);
      this.applyShade(p, screen.y);
    } else {
      this.circleFlash?.setAlpha(flashAlpha);
      this.circleCues(unit.state, now);
      if (unit.state === 'attacking') {
        const phase = (now % LUNGE_PERIOD_MS) / LUNGE_PERIOD_MS;
        const push = Math.max(0, Math.sin(phase * Math.PI * 2)) * this.style.radius * LUNGE_RATIO;
        x += this.style.forward.x * push;
        y += this.style.forward.y * push;
      }
    }
    c.setPosition(x, y);
    c.setDepth(depthFromScreenY(screen.y, DepthLayer.unit));
  }

  /** Büyücü: atış döngüsü sürüyorsa saldırı (başlangıç değişince yeniden), yoksa bekleme/yürüme. */
  private playCaster(
    p: SpriteParts,
    cast: CastCycle,
    state: FrameUnit['state'],
    now: number,
  ): void {
    const startedAt = cast.update(state === 'attacking', now);
    if (startedAt === null)
      this.playAnim(p, state === 'attacking' ? 'idle' : ANIM_FOR_STATE[state]);
    else if (startedAt !== this.castStartedAt) {
      const { dir, flipX } = drawnFacing(p.facing.facing);
      const { fps, frames } = p.data.atlas.anims.attack;
      const frame = Math.round(((now - startedAt) / 1000) * fps);
      p.body.setFlipX(flipX);
      p.body.play({
        key: animKey(p.data.id, 'attack', dir),
        startFrame: Math.min(frames - 1, frame),
      });
      p.anim = 'attack';
    }
    this.castStartedAt = startedAt;
  }

  /**
   * Durum ve yöne göre animasyon. Yalnızca yön değişince döngülü animasyon kaldığı kareden
   * sürer. Saldırı süren durumdur: bir kez oynayan attack bitince yeniden başlar.
   */
  private playAnim(p: SpriteParts, anim: AnimName): void {
    const { dir, flipX } = drawnFacing(p.facing.facing);
    const key = animKey(p.data.id, anim, dir);
    const body = p.body;
    body.setFlipX(flipX);
    const current = body.anims.currentAnim?.key;
    if (current === key) {
      if (anim === 'attack' && !body.anims.isPlaying) body.play(key);
      return;
    }
    const info = p.data.atlas.anims[anim];
    const sameAnim = p.anim === anim && info.loop;
    // Yeni başlayan döngülü animasyon id'ye göre farklı kareden: hepsi aynı adımı atmasın.
    const startFrame = sameAnim
      ? (body.anims.currentFrame?.index ?? 1) - 1
      : info.loop
        ? animStartFrame(this.style.id, info.frames)
        : 0;
    body.play({ key, startFrame });
    p.anim = anim;
  }

  /**
   * Gövdeye id parlaklığı × derinlik gölgesi; maskeye yalnızca derinlik (takım rengi her birimde
   * aynı belirginlikte kalsın). Yuvarlanmış değer değişmedikçe dokunulmaz.
   */
  private applyShade(p: SpriteParts, screenY: number): void {
    const raw = depthShade(screenY, ARENA_BOX.top, ARENA_BOX.top + ARENA_BOX.height);
    const shade = Math.round(raw / SHADE_STEP) * SHADE_STEP;
    if (shade === p.shade) return;
    p.shade = shade;
    const { mode, tint } = brightnessTint(p.brightness * shade);
    p.body
      .setTint(tint)
      .setTintMode(mode === 'screen' ? Phaser.TintModes.SCREEN : Phaser.TintModes.MULTIPLY);
    p.mask?.setTint(scaleColor(this.style.ring, shade));
  }

  /** Maske ve parlama gövdeyle aynı kare ve aynalama. */
  private syncOverlays(p: SpriteParts): void {
    const frame = p.body.frame.name;
    const flipX = p.body.flipX;
    if (p.mask) {
      if (p.mask.frame.name !== frame) p.mask.setFrame(frame);
      p.mask.setFlipX(flipX);
    }
    if (p.flash.visible) {
      if (p.flash.frame.name !== frame) p.flash.setFrame(frame);
      p.flash.setFlipX(flipX);
    }
  }

  private updateDeath(screen: Vec2, now: number): void {
    const c = this.container;
    // Ölüm olayı gelmeden ölü görünen birim (ör. olay kaçtı) doğrudan gizlenir.
    if (this.dyingSince === null) {
      this.hide();
      return;
    }
    const elapsed = now - this.dyingSince;
    let alpha: number;
    let scale = 1;
    if (this.parts) {
      alpha = 1 - Math.max(0, elapsed - this.parts.deathMs) / SPRITE_FADE_MS;
      this.parts.flash.setVisible(false);
      this.syncOverlays(this.parts);
    } else {
      const t = Math.min(1, elapsed / DEATH_MS);
      alpha = 1 - t;
      scale = 1 - (1 - DEATH_END_SCALE) * t;
    }
    if (alpha <= 0) {
      this.hide();
      return;
    }
    this.hpBack.setVisible(false);
    this.hpFill.setVisible(false);
    c.setVisible(true)
      .setPosition(screen.x, screen.y)
      .setAlpha(alpha)
      .setScale(scale)
      .setDepth(depthFromScreenY(screen.y, DepthLayer.unit));
  }

  private hide(): void {
    if (!this.container.visible) return;
    this.container.setVisible(false);
    this.parts?.body.stop();
  }
}
