import { describe, expect, it } from 'vitest';
import { endReasonText } from './resultText';

describe('endReasonText', () => {
  it('her neden için kazanan ve kaybedene ayrı metin', () => {
    for (const reason of ['elimination', 'timeoutHpRatio', 'firstDamage'] as const) {
      expect(endReasonText(reason, true)).not.toBe(endReasonText(reason, false));
      expect(endReasonText(reason, true).length).toBeGreaterThan(0);
    }
  });
});
