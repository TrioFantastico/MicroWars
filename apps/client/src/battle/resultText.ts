import type { BattleEndReason } from '@microwars/shared';

/** Bitiş nedeninin oyuncunun gözünden Türkçe açıklaması. */
export function endReasonText(reason: BattleEndReason, won: boolean): string {
  switch (reason) {
    case 'elimination':
      return won ? 'Rakip ordusu yok edildi.' : 'Ordun yok edildi.';
    case 'timeoutHpRatio':
      return won
        ? 'Süre doldu: toplam can oranın daha yüksekti.'
        : 'Süre doldu: rakibin toplam can oranı daha yüksekti.';
    case 'firstDamage':
      return won
        ? 'Süre doldu, can oranları eşit: ilk hasarı sen verdin.'
        : 'Süre doldu, can oranları eşit: ilk hasarı rakip verdi.';
  }
}
