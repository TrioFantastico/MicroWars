import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { CameraControls } from './CameraControls';
import { clampView, FULL_VIEW } from './camera';

const vp = { width: 1280, height: 720, topBar: 64, bottomBar: 96, rightBar: 260 };
const LEFT = { button: 0, buttons: 1 };
const RIGHT = { button: 2, buttons: 2 };

/** Phaser işaretçisinin kullanılan alanları. */
function pointer(
  x: number,
  y: number,
  fields: { button: number; buttons: number; downTime?: number; upTime?: number } = LEFT,
): Phaser.Input.Pointer {
  return {
    ...{ x, y, downX: x, downY: y, downTime: 0, upTime: 0, isDown: true, ...fields },
    rightButtonDown: () => (fields.buttons & 2) !== 0,
    leftButtonDown: () => (fields.buttons & 1) !== 0,
  } as unknown as Phaser.Input.Pointer;
}

function setup() {
  const page = new EventTarget();
  const camera = { setZoom: vi.fn(() => camera), centerOn: vi.fn(() => camera) };
  const input: { pointer1?: Phaser.Input.Pointer; pointer2?: Phaser.Input.Pointer } = {};
  const cancelGesture = vi.fn();
  const scene = {
    game: { canvas: { ownerDocument: page } },
    cameras: { main: camera },
    scale: { displayScale: { x: 1 } },
    input,
  } as unknown as Phaser.Scene;
  const inMap = (p: { x: number; y: number }) => p.x < 1020 && p.y > 64 && p.y < 624;
  const controls = new CameraControls(scene, vp, { inMap, cancelGesture });
  controls.setView(clampView({ zoom: 2, centerX: 500, centerY: 340 }, vp));
  return { controls, input, page, cancelGesture };
}

describe('ortak kamera girdisi', () => {
  it('sol tuş ve tek parmak sahneye kalır', () => {
    const { controls } = setup();
    expect(controls.down(pointer(400, 300))).toBe(false);
    expect(controls.move(pointer(450, 300))).toBe(false);
    expect(controls.up(pointer(450, 300, { button: 0, buttons: 0 }), true)).toBe(false);
  });

  it('sağ tuş basılı kaydırır, zoom değişmez; bırakınca durur', () => {
    const { controls } = setup();
    const before = controls.view;
    expect(controls.down(pointer(400, 300, RIGHT))).toBe(true);
    expect(controls.move(pointer(460, 280, RIGHT))).toBe(true);
    expect(controls.view.zoom).toBe(2);
    expect(controls.view.centerX).toBeCloseTo(before.centerX - 30, 9);
    expect(controls.view.centerY).toBeCloseTo(before.centerY + 10, 9);
    expect(controls.up(pointer(460, 280, { button: 2, buttons: 0 }), false)).toBe(true);
    const after = controls.view;
    expect(controls.move(pointer(600, 280, { button: 2, buttons: 0 }))).toBe(false);
    expect(controls.view).toEqual(after);
  });

  it('sol sürükleme sürerken veya harita dışında sağ tık kaydırmaz, sahneye de gitmez', () => {
    const { controls } = setup();
    const before = controls.view;
    expect(controls.down(pointer(400, 300, { button: 2, buttons: 3 }))).toBe(true);
    expect(controls.move(pointer(450, 300, { button: 2, buttons: 3 }))).toBe(false);
    expect(controls.up(pointer(450, 300, { button: 2, buttons: 1 }), true)).toBe(true);
    expect(controls.down(pointer(1100, 300, RIGHT))).toBe(true);
    expect(controls.move(pointer(1000, 300, RIGHT))).toBe(false);
    expect(controls.view).toEqual(before);
  });

  it('ikinci parmak sürüklemeyi iptal eder; bütün parmaklar kalkana kadar olaylar kameranın', () => {
    const { controls, input, cancelGesture } = setup();
    input.pointer1 = pointer(400, 300);
    expect(controls.down(input.pointer1)).toBe(false);
    input.pointer2 = pointer(600, 300);
    expect(controls.down(input.pointer2)).toBe(true);
    expect(cancelGesture).toHaveBeenCalledTimes(1);
    input.pointer2.x = 620;
    expect(controls.move(input.pointer2)).toBe(true);
    expect(controls.view.zoom).toBeCloseTo(2.2, 9);
    input.pointer2.isDown = false;
    expect(controls.up(input.pointer2, false)).toBe(true);
    expect(controls.move(input.pointer1)).toBe(true);
    input.pointer1.isDown = false;
    expect(controls.up(input.pointer1, false)).toBe(true);
    expect(controls.move(input.pointer1)).toBe(false);
  });

  it('çift dokunuş tam görünüm; panelde veya sürüklerken değil', () => {
    const { controls } = setup();
    const tap = (x: number, time: number, dragging = false) =>
      controls.up(
        pointer(x, 300, { button: 0, buttons: 0, downTime: time, upTime: time }),
        dragging,
      );
    const before = controls.view;
    tap(1100, 0);
    tap(1100, 100);
    tap(400, 1000, true);
    tap(400, 1100);
    expect(controls.view).toEqual(before);
    tap(405, 1250);
    expect(controls.view).toEqual(FULL_VIEW(vp));
  });

  it('kaydırırken tekerlek: kaydırma yeni zoomdan sürer', () => {
    const { controls } = setup();
    controls.down(pointer(400, 300, RIGHT));
    controls.wheel(pointer(400, 300, RIGHT), -100);
    const zoomed = controls.view;
    expect(zoomed.zoom).toBeGreaterThan(2);
    controls.move(pointer(400, 300, RIGHT));
    expect(controls.view.zoom).toBeCloseTo(zoomed.zoom, 9);
    expect(controls.view.centerX).toBeCloseTo(zoomed.centerX, 9);
  });

  it('sağ tık menüsü sahne açıkken kapalı, kapanınca eski hâli', () => {
    const { controls, page } = setup();
    const open = () => page.dispatchEvent(new Event('contextmenu', { cancelable: true }));
    expect(open()).toBe(false);
    controls.destroy();
    expect(open()).toBe(true);
  });
});
