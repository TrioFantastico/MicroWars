import type { BattleEndReason } from '@microwars/shared';

const TIEBREAK_TEXT = 'Tam eşitlik! Kazananı kura belirledi.';

/** Bitiş nedeninin oyuncunun gözünden Türkçe açıklaması. */
export function endReasonText(reason: BattleEndReason, won: boolean): string {
  switch (reason) {
    case 'elimination':
      return won ? 'Rakip ordusu yok edildi.' : 'Ordun yok edildi.';
    case 'timeoutHpRatio':
      return won
        ? 'Süre doldu: birliklerinin can oranı daha yüksekti.'
        : 'Süre doldu: rakip birliklerin can oranı daha yüksekti.';
    case 'firstDamage':
      return won
        ? 'Süre doldu, can oranları eşit: ilk hasarı sen verdin.'
        : 'Süre doldu, can oranları eşit: ilk hasarı rakip verdi.';
    case 'tiebreak':
      return TIEBREAK_TEXT;
    default:
      // Sözleşmeye yeni neden eklenirse istemci çökmesin.
      return TIEBREAK_TEXT;
  }
}
