import { describe, expect, it } from 'vitest';
import { resourceSegments } from './resourceSegments';

describe('kaynak ikonları', () => {
  it('sayıdan sonra gelen sözcük ikon olur', () => {
    expect(resourceSegments('Ganimet: 120 altın, 45 odun')).toEqual([
      { kind: 'text', text: 'Ganimet: 120' },
      { kind: 'icon', icon: 'gold' },
      { kind: 'text', text: ', 45' },
      { kind: 'icon', icon: 'wood' },
    ]);
    expect(resourceSegments('+12 altın')).toEqual([
      { kind: 'text', text: '+12' },
      { kind: 'icon', icon: 'gold' },
    ]);
  });

  it('sayıdan önce gelen sözcük (iki nokta dahil) ikon olur', () => {
    expect(resourceSegments('Altın 12 · Odun 3')).toEqual([
      { kind: 'icon', icon: 'gold' },
      { kind: 'text', text: '12 · ' },
      { kind: 'icon', icon: 'wood' },
      { kind: 'text', text: '3' },
    ]);
    expect(resourceSegments('Altın: 500   Odun: -3')[2]).toEqual({ kind: 'icon', icon: 'wood' });
  });

  it('sayıya bitişik olmayan sözcük ve ikonu olmayan kaynak yazı kalır', () => {
    expect(resourceSegments('Altın yetmiyor')).toEqual([{ kind: 'text', text: 'Altın yetmiyor' }]);
    expect(resourceSegments('5 altın, 2 odun', (i) => i === 'wood')).toEqual([
      { kind: 'text', text: '5 altın, 2' },
      { kind: 'icon', icon: 'wood' },
    ]);
  });
});
