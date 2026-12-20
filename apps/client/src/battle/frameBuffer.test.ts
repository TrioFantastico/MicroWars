import { describe, expect, it } from 'vitest';
import type { FrameUnit, SimEvent, SimFrame } from '@microwars/shared';
import { battleSecondsLeft, FrameBuffer } from './frameBuffer';

function unit(id: number, x: number, hp = 100, state: FrameUnit['state'] = 'moving'): FrameUnit {
  return { id, team: 0, slot: 0, championId: 'barbar', x, y: 0, hp, maxHp: 100, state };
}
function frame(tick: number, units: FrameUnit[]): SimFrame {
  return { tick, units, structures: [], events: [] };
}

describe('FrameBuffer', () => {
  it('yapılar ulaşılan kareden gelir', () => {
    const b = new FrameBuffer(50, 50);
    const st = (hp: number) => ({
      id: 's1',
      type: 'havan',
      x: 1,
      y: 1,
      hp,
      maxHp: 100,
      destroyed: false,
    });
    expect(b.structures()).toEqual([]);
    b.pushFrame({ ...frame(1, []), structures: [st(100)] });
    b.pushFrame({ ...frame(2, []), structures: [st(60)] });
    b.advance(50); // 1
    b.advance(25); // 1.5
    expect(b.structures()[0]!.hp).toBe(100);
    b.advance(25); // 2
    expect(b.structures()[0]!.hp).toBe(60);
  });

  it('kare gelmeden boş', () => {
    const b = new FrameBuffer(50, 50);
    expect(b.hasFrame).toBe(false);
    expect(b.tick).toBeNull();
    expect(b.sample()).toEqual([]);
  });

  it('ilk kareyi gecikme boyunca tutar, sonra iki kare arasında ara değerler', () => {
    const b = new FrameBuffer(50, 50);
    b.pushFrame(frame(1, [unit(1, 0)]));
    expect(b.tick).toBe(1);
    b.pushFrame(frame(2, [unit(1, 10, 80, 'attacking')]));
    b.advance(50); // render 0 → 1
    expect(b.sample()[0]!.x).toBe(0);
    b.advance(25); // 1.5
    const u = b.sample()[0]!;
    expect(u.x).toBe(5);
    // Can ve durum ulaşılan kareden.
    expect(u.hp).toBe(100);
    expect(u.state).toBe('moving');
    b.advance(25);
    expect(b.sample()[0]).toMatchObject({ x: 10, hp: 80, state: 'attacking' });
  });

  it('sunucu aralığında (100 ms, 2 tick) aynı oranda ilerler', () => {
    const b = new FrameBuffer(100, 50);
    b.pushFrame(frame(2, [unit(1, 0)]));
    b.pushFrame(frame(4, [unit(1, 8)]));
    b.advance(100); // 0 → 2
    b.advance(50); // 3
    expect(b.sample()[0]!.x).toBe(4);
  });

  it('en son kareyi geçmez, eski kareyi kabul etmez', () => {
    const b = new FrameBuffer(50, 50);
    b.pushFrame(frame(1, [unit(1, 0)]));
    b.pushFrame(frame(2, [unit(1, 10)]));
    b.pushFrame(frame(2, [unit(1, 99)]));
    b.advance(1000);
    expect(b.tick).toBe(2);
    expect(b.sample()[0]!.x).toBe(10);
  });

  it('çok geride kalırsa son karenin bir aralık gerisine atlar', () => {
    const b = new FrameBuffer(50, 50);
    for (let t = 1; t <= 20; t++) b.pushFrame(frame(t, [unit(1, t)]));
    b.advance(0);
    expect(b.tick).toBe(19);
  });

  it('olaylar çizilen tick onlara ulaşınca bir kez verilir', () => {
    const b = new FrameBuffer(50, 50);
    const death: SimEvent = { type: 'death', tick: 2, unitId: 1 };
    b.pushFrame(frame(1, [unit(1, 0)]));
    b.pushFrame(frame(2, [unit(1, 0, 0, 'dead')]));
    b.pushEvents([death]);
    b.advance(50); // tick 1
    expect(b.takeEvents()).toEqual([]);
    b.advance(50); // tick 2
    expect(b.takeEvents()).toEqual([death]);
    expect(b.takeEvents()).toEqual([]);
  });

  describe('yetişme meteoru atlamaz', () => {
    const cast: SimEvent = { type: 'meteor', tick: 5, phase: 'cast', team: 0, x: 1, y: 2 };
    const impact: SimEvent = { ...cast, tick: 45, phase: 'impact' };
    const fill = (b: FrameBuffer, to: number) => {
      for (let t = 1; t <= to; t++) b.pushFrame(frame(t, [unit(1, t)]));
    };

    it('verilmemiş cast tickinde durur, impact verilene kadar normal hızda oynar', () => {
      const b = new FrameBuffer(50, 50);
      b.pushFrame(frame(1, [unit(1, 1)]));
      b.advance(0);
      // Sekme gizliyken 60 tick ve meteorun iki olayı birikti.
      fill(b, 60);
      b.pushEvents([cast, impact]);
      b.advance(16);
      expect(b.tick).toBe(5);
      expect(b.takeEvents()).toEqual([cast]);
      // Uyarı sürerken atlanmaz.
      b.advance(50);
      expect(b.tick).toBe(6);
      expect(b.takeEvents()).toEqual([]);
      b.advance(39 * 50);
      expect(b.tick).toBe(45);
      expect(b.takeEvents()).toEqual([impact]);
      // Meteor bitti: yine yetişir.
      b.advance(16);
      expect(b.tick).toBe(59);
    });

    it('rakip meteoru yoksa eskisi gibi atlar; geri gitmez', () => {
      const b = new FrameBuffer(50, 50);
      fill(b, 20);
      b.pushEvents([{ type: 'death', tick: 3, unitId: 1 }]);
      b.advance(0);
      expect(b.tick).toBe(19);
      b.pushEvents([{ ...cast, tick: 10 }]);
      b.advance(0);
      expect(b.tick).toBe(19);
    });
  });

  it('örnek dizisi yeniden kullanılır', () => {
    const b = new FrameBuffer(50, 50);
    b.pushFrame(frame(1, [unit(1, 0)]));
    const first = b.sample()[0];
    expect(b.sample()[0]).toBe(first);
  });
});

describe('battleSecondsLeft', () => {
  it('tick 0 tam süre, sona doğru azalır, eksiye düşmez', () => {
    expect(battleSecondsLeft(0, 90, 50)).toBe(90);
    expect(battleSecondsLeft(1, 90, 50)).toBe(90);
    expect(battleSecondsLeft(20, 90, 50)).toBe(89);
    expect(battleSecondsLeft(5000, 90, 50)).toBe(0);
  });
});
