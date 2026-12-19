import { describe, expect, it } from 'vitest';
import type { BattleEndReason } from '@microwars/shared';
import { endReasonText } from './resultText';

const TIEBREAK = 'Tam eşitlik! Kazananı kura belirledi.';

describe('endReasonText', () => {
  it('elimination, süre ve ilk hasar için kazanan ve kaybedene ayrı metin', () => {
    for (const reason of ['elimination', 'timeoutHpRatio', 'firstDamage'] as const) {
      expect(endReasonText(reason, true)).not.toBe(endReasonText(reason, false));
    }
    expect(endReasonText('timeoutHpRatio', true)).toBe(
      'Süre doldu: birliklerinin can oranı daha yüksekti.',
    );
    expect(endReasonText('timeoutHpRatio', false)).toBe(
      'Süre doldu: rakip birliklerin can oranı daha yüksekti.',
    );
  });

  it('kura iki oyuncuya da aynı metni gösterir', () => {
    expect(endReasonText('tiebreak', true)).toBe(TIEBREAK);
    expect(endReasonText('tiebreak', false)).toBe(TIEBREAK);
  });

  it('bilinmeyen neden kura metnine düşer', () => {
    expect(endReasonText('yeniNeden' as BattleEndReason, true)).toBe(TIEBREAK);
  });
});
