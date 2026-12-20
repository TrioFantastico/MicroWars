import type { Command, MatchReport, RaidInput, Team } from '@microwars/shared';
import type { Side } from '../ui/side';
import type { ReplaySpeed } from './RaidSource';

export type ReplayViewer = 'attacker' | 'defender';

/** Baskın sahnesini salt izleme kipinde açan veri (sahne verisi olarak geçer). */
export interface ReplayView {
  input: RaidInput;
  commands: readonly Command[];
  viewer: ReplayViewer;
  /** Kapat'ta dönülecek sahne ve verisi. */
  back: { scene: string; data?: object };
  speed?: ReplaySpeed;
}

/** Baskını meydan savaşının kazananı yapar: kazanan saldıran, öteki savunan. */
export function replayViewer(report: Pick<MatchReport, 'winner'>, team: Team): ReplayViewer {
  return report.winner === team ? 'attacker' : 'defender';
}

/** Saldıran birimlerin bakış açısına göre rengi: savunan için rakip. */
export function attackerSide(viewer: ReplayViewer): Side {
  return viewer === 'defender' ? 'enemy' : 'own';
}

export function nextSpeed(speed: ReplaySpeed): ReplaySpeed {
  return speed === 1 ? 2 : 1;
}
