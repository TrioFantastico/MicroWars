import { describe, expect, it } from 'vitest';
import { countUpText, hasResourceNumbers } from './countUp';

describe('countUpText', () => {
  const row = 'Ganimet: 120 altın, 40 odun';

  it('sıfırdan başlar, yarıda yarısı, sonda aynı yazı', () => {
    expect(countUpText(row, 0)).toBe('Ganimet: 0 altın, 0 odun');
    expect(countUpText(row, 0.5)).toBe('Ganimet: 60 altın, 20 odun');
    expect(countUpText(row, 1)).toBe(row);
  });

  it('işaretleri korur, kaynak dışı sayılara dokunmaz', () => {
    expect(countUpText('Net: +10 altın, -4 odun', 0.5)).toBe('Net: +5 altın, -2 odun');
    expect(countUpText('Verilen hasar: 300', 0)).toBe('Verilen hasar: 300');
    expect(hasResourceNumbers('Verilen hasar: 300')).toBe(false);
    expect(hasResourceNumbers(row)).toBe(true);
  });
});
