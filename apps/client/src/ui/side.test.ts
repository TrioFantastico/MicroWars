import { describe, expect, it } from 'vitest';
import { SIDE_COLORS, sideOf, teamPalette } from './side';

describe('side', () => {
  it('kendi takımı her zaman own, rakip enemy', () => {
    expect(sideOf(0, 0)).toBe('own');
    expect(sideOf(1, 1)).toBe('own');
    expect(sideOf(1, 0)).toBe('enemy');
    expect(sideOf(0, 1)).toBe('enemy');
  });

  it('takım 1 oyuncusu kendini takım 0 oyuncusuyla aynı renkte görür', () => {
    expect(teamPalette(1, 1)).toEqual(teamPalette(0, 0));
    expect(teamPalette(0, 1)).toEqual(teamPalette(1, 0));
    expect(SIDE_COLORS.own.unit).not.toBe(SIDE_COLORS.enemy.unit);
  });
});
