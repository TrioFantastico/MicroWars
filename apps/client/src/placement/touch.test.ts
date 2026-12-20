import { describe, expect, it } from 'vitest';
import {
  buttonTouchArea,
  DRAG_LIFT_CSS,
  dragPoint,
  dropsOnBar,
  MIN_BUTTON_CSS,
  nearestTarget,
  TOUCH_RADIUS_CSS,
  touchRadius,
} from './touch';

describe('yerleşim dokunma hesapları', () => {
  it('dokunma yarıçapı her zoom ve ekranda en az 32 CSS px; büyük grup kendi boyunda', () => {
    expect(TOUCH_RADIUS_CSS).toBe(32);
    for (const displayScale of [0.8, 1, 2])
      for (const zoom of [1, 1.45, 2.5])
        expect((touchRadius(1, zoom, displayScale) * zoom) / displayScale).toBeCloseTo(32, 9);
    expect(touchRadius(200, 1, 1)).toBe(200);
  });

  it('çakışmada parmağa en yakın grup, sıra ve derinlik fark etmez', () => {
    const a = { id: 1, x: 0, y: 0, radius: 40 };
    const b = { id: 2, x: 30, y: 10, radius: 40 };
    for (const targets of [
      [a, b],
      [b, a],
    ]) {
      expect(nearestTarget({ x: 5, y: 0 }, targets)).toBe(1);
      expect(nearestTarget({ x: 25, y: 8 }, targets)).toBe(2);
    }
    // Daire: çaprazda da yarıçap kadar.
    expect(nearestTarget({ x: 0, y: -39 }, [a])).toBe(1);
    expect(nearestTarget({ x: 30, y: -30 }, [a])).toBeNull();
    expect(nearestTarget({ x: 0, y: 0 }, [])).toBeNull();
  });

  it('dokunmatikte grup parmağın 48 CSS px üstünde, farede imleçte', () => {
    const p = { x: 300, y: 400 };
    expect(DRAG_LIFT_CSS).toBe(48);
    expect(dragPoint(p, true, 2)).toEqual({ x: 300, y: 304 });
    expect(dragPoint(p, false, 2)).toEqual(p);
  });

  it('çubuğa bırakma: fare hep, parmakta yalnız yukarıdaki yer geçersizse', () => {
    const bar = 576;
    const onBar = { x: 300, y: 600 };
    expect(dropsOnBar(onBar, onBar, bar, true)).toBe(true);
    const lifted = dragPoint(onBar, true, 2);
    expect(dropsOnBar(onBar, lifted, bar, true)).toBe(false);
    expect(dropsOnBar(onBar, lifted, bar, false)).toBe(true);
    const above = { x: 300, y: 500 };
    expect(dropsOnBar(above, dragPoint(above, true, 2), bar, false)).toBe(false);
  });

  it('buton alanı telefonda en az 44 CSS px, sınırın içinde; masaüstünde butonun kendisi', () => {
    const button = { x: 120, y: 682, width: 120, height: 64 };
    const card = { left: 40, right: 200, top: 580, bottom: 716 };
    const phone = buttonTouchArea(button, 2, card);
    expect((phone.bottom - phone.top) / 2).toBe(MIN_BUTTON_CSS);
    expect(phone).toEqual({ left: 60, right: 180, top: 628, bottom: 716 });
    expect(buttonTouchArea(button, 1, card)).toEqual({
      left: 60,
      right: 180,
      top: 650,
      bottom: 714,
    });
    // Çok küçük ekranda alan karttan taşmaz.
    expect(buttonTouchArea(button, 5, card)).toEqual(card);
  });
});
