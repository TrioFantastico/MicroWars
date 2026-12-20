import type { MatchReport, RaidEndReason, Resources, Team } from '@microwars/shared';

const REASON: Record<RaidEndReason, string> = {
  allDestroyed: 'tüm yapılar yıkıldı',
  attackersDead: 'saldıran birlikler tükendi',
  retreat: 'saldıran geri çekildi',
  timeout: 'süre doldu',
};

const amount = (r: Resources) => `${Math.floor(r.gold)} altın, ${Math.floor(r.wood)} odun`;

/**
 * Rapor ekranı satırları (iki oyuncuda aynı rapor, kendi bakışıyla). Değerler sunucudan;
 * savunanın gerçek kaybı (%5 sınırlı transfer) ham ganimetten ayrı satırdadır.
 */
export function reportRows(report: MatchReport, team: Team): string[] {
  const won = report.winner === team;
  const rows = [`Savaş: ${won ? 'kazandın' : 'kaybettin'}`];
  const raid = report.raid;
  if (!raid) {
    rows.push('Baskın yapılmadı');
  } else {
    const destroyed = raid.destroyedStructureIds.length;
    const hall = raid.townHallDestroyed ? ', belediye düştü' : '';
    rows.push(`Baskın: ${REASON[raid.reason]}, ${destroyed} yapı yıkıldı${hall}`);
  }
  rows.push(`Kazanılan: ${amount(report.earned)}`);
  if (raid) {
    rows.push(
      `${won ? 'Rakibin gerçek kaybı' : 'Senin gerçek kaybın'}: ${amount(report.defenderLoss)}`,
    );
    rows.push(`Fetih bonusu: ${report.conquestBonus ? amount(report.conquestBonus) : 'yok'}`);
  }
  return rows;
}

const isZero = (r: Resources) => Math.floor(r.gold) <= 0 && Math.floor(r.wood) <= 0;
const loss = (r: Resources) => `-${Math.floor(r.gold)} altın, -${Math.floor(r.wood)} odun`;

/** Arkadayken rapor gelince savunanın göreceği bildirim (değerler sunucunun raporundan). */
export function defenderNoticeText(report: MatchReport): string {
  if (!report.raid) return 'Rakip baskın yapmadı';
  if (isZero(report.defenderLoss)) return 'Köyün dayandı, kaybın yok';
  return `Köyüne saldırıldı: ${loss(report.defenderLoss)}`;
}

/** Kazanılan - kaybedilen, kaynak başına (gösterilen tam sayılardan, aşağı yuvarlanmış). */
export function netResources(earned: Resources, lost: Resources): Resources {
  return {
    gold: Math.floor(earned.gold) - Math.floor(lost.gold),
    wood: Math.floor(earned.wood) - Math.floor(lost.wood),
  };
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** "Net: +10 altın, -3 odun" (sıfır işaretsiz). */
export function netText(net: Resources): string {
  return `Net: ${signed(net.gold)} altın, ${signed(net.wood)} odun`;
}

/** Savunanın rapor ekranı: büyük kayıp, meydan ödülü, net, sonra özet satırları. */
export interface DefenderReport {
  headline: string;
  prize: string;
  net: string;
  rows: string[];
}

/** Baskına uğrayan oyuncu için düzen; kazanan veya baskın yoksa null (düz satırlar kullanılır). */
export function defenderReport(report: MatchReport, team: Team): DefenderReport | null {
  if (report.winner === team || !report.raid) return null;
  const raid = report.raid;
  const destroyed = raid.destroyedStructureIds.length;
  const hall = raid.townHallDestroyed ? ', belediye düştü' : '';
  return {
    headline: isZero(report.defenderLoss)
      ? 'Köyün dayandı, kaybın yok'
      : `Kaybın: ${loss(report.defenderLoss)}`,
    prize: `Meydan ödülü: ${amount(report.earned)}`,
    net: netText(netResources(report.earned, report.defenderLoss)),
    rows: ['Savaş: kaybettin', `Baskın: ${REASON[raid.reason]}, ${destroyed} yapı yıkıldı${hall}`],
  };
}
