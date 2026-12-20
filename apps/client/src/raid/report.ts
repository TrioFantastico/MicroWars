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
