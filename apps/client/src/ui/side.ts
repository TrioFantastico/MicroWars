import type { Team } from '@microwars/shared';
import { Colors } from './theme';

/** Bakış açısı: kendi taraf her zaman 'own', rakip 'enemy' (takım numarasından bağımsız). */
export type Side = 'own' | 'enemy';

export interface SidePalette {
  /** Birim halkası, kart ve slot kenarı. */
  unit: number;
  /** Zemin yarısının karıştırıldığı renk. */
  ground: number;
}

/** Bakış açısına göre renkler; zemin, birim, kart ve rakip slotları yalnızca buradan okur. */
export const SIDE_COLORS: Record<Side, SidePalette> = {
  own: { unit: Colors.ownUnit, ground: Colors.ownGround },
  enemy: { unit: Colors.enemyUnit, ground: Colors.enemyUnit },
};

export function sideOf(team: Team, viewerTeam: Team): Side {
  return team === viewerTeam ? 'own' : 'enemy';
}

/** Bir takımın, verilen oyuncunun gözünden renkleri. */
export function teamPalette(team: Team, viewerTeam: Team): SidePalette {
  return SIDE_COLORS[sideOf(team, viewerTeam)];
}
