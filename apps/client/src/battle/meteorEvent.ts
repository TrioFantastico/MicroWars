import type { SimEvent, Team } from '@microwars/shared';
import { sideOf, type Side } from '../ui/side';

export type MeteorEvent = Extract<SimEvent, { type: 'meteor' }>;

/** Bir meteor olayının izleyen oyuncu için çizimi (saf). */
export interface MeteorEffect {
  kind: MeteorEvent['phase'];
  /** Aynı meteorun cast ve impact olaylarını eşler (takım + dünya noktası). */
  key: string;
  /** Renk tarafı: kendi meteoru 'own' (mavi), rakibinki 'enemy' (kırmızı). */
  side: Side;
  /** Kendi takımının cast'i hakkı düşürür. */
  ownCast: boolean;
}

/** Her iki takımın olayı da çizilir; takım yalnızca rengi ve hak düşmesini belirler. */
export function meteorEffect(e: MeteorEvent, viewerTeam: Team): MeteorEffect {
  const side = sideOf(e.team, viewerTeam);
  return {
    kind: e.phase,
    key: `${e.team}:${e.x}:${e.y}`,
    side,
    ownCast: e.phase === 'cast' && side === 'own',
  };
}

/** Çarpmaya leadTicks veya daha az kaldı mı (patlamadan önce diğer sesler kısılsın). */
export function impactSoon(
  renderTick: number,
  castTick: number,
  delayTicks: number,
  leadTicks: number,
): boolean {
  return renderTick >= castTick + delayTicks - leadTicks;
}
