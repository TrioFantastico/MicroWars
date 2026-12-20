import type Phaser from 'phaser';
import type { Vec2 } from '@microwars/shared';
import {
  FULL_VIEW,
  isDoubleTap,
  panView,
  pinchView,
  wheelView,
  type CameraView,
  type FingerPair,
  type Tap,
  type Viewport,
} from './camera';

/** Dokunuş (tap) sınırları: bundan uzun basış veya uzağa kayan parmak (CSS px) sayılmaz. */
const TAP = { maxMs: 250, moveCss: 10 } as const;
const RIGHT_BUTTON = 2;

export interface CameraControlOptions {
  /** Ekran noktası haritada mı (çubuk ve panel dışında): çift dokunuş ve sağ tık kaydırma için. */
  inMap: (p: Vec2) => boolean;
  /** İkinci parmak indi: sahne süren basışı ve sürüklemeyi iptal eder. */
  cancelGesture: () => void;
}

const at = (p: Vec2): Vec2 => ({ x: p.x, y: p.y });

/**
 * Yerleşim ve Köy ekranının ortak kamera girdisi: iki parmakla zoom ve kaydırma, tekerlekle zoom,
 * sağ tık basılı kaydırma, çift dokunuş / çift tıkla tam görünüm. Hesap iso/camera'da (saf).
 * Sahne olaylarını önce buraya verir; `true` dönerse olay kameranındır, sahne işlemez.
 */
export class CameraControls {
  private current: CameraView;
  /** İki parmak hareketi; bütün parmaklar kalkana kadar tek parmak girdisi başlamaz. */
  private pinch: { view: CameraView; from: FingerPair } | null = null;
  private pan: { view: CameraView; from: Vec2 } | null = null;
  private lastTap: Tap | null = null;
  private readonly page: Document;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly viewport: Viewport,
    private readonly options: CameraControlOptions,
  ) {
    this.current = FULL_VIEW(viewport);
    // Canvas dışında (boş kenarda) bırakılan sağ tık da menü açmasın.
    this.page = scene.game.canvas.ownerDocument;
    this.page.addEventListener('contextmenu', blockMenu);
  }

  /** Sahne kapanınca çağrılır. */
  destroy(): void {
    this.page.removeEventListener('contextmenu', blockMenu);
  }

  get view(): CameraView {
    return this.current;
  }

  /** Ana kamerayı görünüme kurar (UI kamerası etkilenmez). */
  setView(view: CameraView): void {
    this.current = view;
    this.scene.cameras.main.setZoom(view.zoom).centerOn(view.centerX, view.centerY);
  }

  down(pointer: Phaser.Input.Pointer): boolean {
    const [a, b] = this.fingersDown();
    if (a && b) {
      this.options.cancelGesture();
      this.lastTap = null;
      this.pinch = { view: this.current, from: [a, b] };
      return true;
    }
    this.pinch = null;
    if (this.pan) return true;
    if (!pointer.rightButtonDown()) return false;
    // Sol tuşla sürüklerken basılan sağ tık yok sayılır.
    if (!pointer.leftButtonDown() && this.options.inMap(at(pointer)))
      this.pan = { view: this.current, from: at(pointer) };
    return true;
  }

  move(pointer: Phaser.Input.Pointer): boolean {
    if (this.pinch) {
      const [a, b] = this.fingersDown();
      if (a && b) this.setView(pinchView(this.pinch.view, this.pinch.from, [a, b], this.viewport));
      return true;
    }
    if (!this.pan) return false;
    if (pointer.buttons === 0) this.pan = null;
    else this.setView(panView(this.pan.view, this.pan.from, at(pointer), this.viewport));
    return true;
  }

  /** dragging: sahnede süren sürükleme var; bırakışı dokunuş sayılmaz. */
  up(pointer: Phaser.Input.Pointer, dragging: boolean): boolean {
    if (this.pinch) {
      if (this.fingersDown().length === 0) this.pinch = null;
      return true;
    }
    const rightUp = pointer.button === RIGHT_BUTTON;
    if (this.pan) {
      if (rightUp || pointer.buttons === 0) this.pan = null;
      return true;
    }
    if (rightUp) return true;
    if (!dragging) this.tap(pointer);
    return false;
  }

  wheel(pointer: Phaser.Input.Pointer, deltaY: number): void {
    this.setView(wheelView(this.current, at(pointer), deltaY, this.viewport));
    // Kaydırırken zoom: kaydırma yeni görünümden sürer.
    if (this.pan) this.pan = { view: this.current, from: at(pointer) };
  }

  /** Haritada kısa dokunuş; ikincisi tam görünüme döner. */
  private tap(pointer: Phaser.Input.Pointer): void {
    const tap = { ...at(pointer), at: pointer.upTime };
    const scale = this.scene.scale.displayScale.x;
    const moved = Math.hypot(tap.x - pointer.downX, tap.y - pointer.downY) / scale;
    const short = pointer.upTime - pointer.downTime <= TAP.maxMs && moved <= TAP.moveCss;
    if (!short || !this.options.inMap(tap)) {
      this.lastTap = null;
      return;
    }
    const double = isDoubleTap(this.lastTap, tap, scale);
    this.lastTap = double ? null : tap;
    if (double) this.setView(FULL_VIEW(this.viewport));
  }

  /** Ekrana basan parmaklar (fare sayılmaz). */
  private fingersDown(): Vec2[] {
    const { pointer1, pointer2 } = this.scene.input;
    return [pointer1, pointer2].filter((p) => p?.isDown).map(at);
  }
}

const blockMenu = (event: Event): void => event.preventDefault();
