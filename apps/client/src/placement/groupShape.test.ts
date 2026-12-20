import { balance } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { isoForArena } from '../iso/projection';
import { groupScreenRadii, groupWorldRadius } from './groupShape';

describe('grup boyutu', () => {
  it('alan asker sayısıyla doğru orantılı büyür', () => {
    expect(groupWorldRadius(1, 0.3)).toBeCloseTo(0.3);
    expect(groupWorldRadius(4, 0.3)).toBeCloseTo(0.6);
    expect(groupWorldRadius(0, 0.3)).toBeCloseTo(0.3);
  });

  it('izometrik elips 2:1 oranındadır', () => {
    const { rx, ry } = groupScreenRadii(1, isoForArena(Object.values(balance.arenas)[0]!));
    expect(rx / ry).toBeCloseTo(2);
  });
});
