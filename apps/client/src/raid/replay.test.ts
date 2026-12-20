import { describe, expect, it } from 'vitest';
import { attackerSide, nextSpeed, replayViewer } from './replay';

describe('tekrar bakışı', () => {
  it('meydanı kazanan saldıran, öteki savunan; savunan saldıranları rakip renginde görür', () => {
    expect(replayViewer({ winner: 0 }, 0)).toBe('attacker');
    expect(replayViewer({ winner: 0 }, 1)).toBe('defender');
    expect(attackerSide('attacker')).toBe('own');
    expect(attackerSide('defender')).toBe('enemy');
  });

  it('hız 1x ↔ 2x', () => {
    expect(nextSpeed(1)).toBe(2);
    expect(nextSpeed(2)).toBe(1);
  });
});
