import type { MatchReport, Team } from '@microwars/shared';
import type { MatchIntent } from './session';

/**
 * Arkaya alınmış maçın raporu: üstte bildirim (StatusScene) gösterilir, dokununca rapor ekranı
 * bu bilgiyle açılır. Oturum o sırada başka işe (Menü, antrenman) ait olabileceği için maçın
 * oturum bilgisi (niyet, takım, arena) burada saklanır.
 */
export interface RaidNotice {
  text: string;
  report: MatchReport;
  team: Team;
  intent: MatchIntent;
  arenaId: string;
}

let pending: RaidNotice | null = null;

export function showRaidNotice(notice: RaidNotice): void {
  pending = notice;
}

/** Gösterilmeyi bekleyen bildirimi alır ve kuyruğu boşaltır. */
export function takeRaidNotice(): RaidNotice | null {
  const notice = pending;
  pending = null;
  return notice;
}
