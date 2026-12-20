import { balance, type Behavior } from '@microwars/shared';
import type { LoopFile } from './fileSounds';
import type { SoundId } from './recipes';

/**
 * Şampiyon → ses profili (tek tablo). Şampiyon adı başka yerde geçmez; tabloda olmayan
 * şampiyon davranış tipine (behavior) göre varsayılan profili alır.
 */
export interface SoundProfile {
  /** Saldırı animasyonunun atış karesinde (okçu, büyücü). */
  shot?: SoundId;
  /** Saldırı animasyonunun vuruş karesinde (yakın dövüş, ağır). */
  swing?: SoundId;
  /** İsabet: yalnız kaynağı belli 'damage' olayında (yerel sim ve online savaş). */
  impact?: SoundId;
  /** Yürüme animasyonunun yere basma karesinde. */
  step?: SoundId;
  /** Adımda çok hafif ekran titremesi (dev). */
  stepShake?: boolean;
  /** Grup hücum nidası. */
  charge?: SoundId;
  /** Grup yürürken döngü (dosya varsa; yoksa step sentezi kare tetiğinden). */
  run?: LoopFile;
}

/** Animasyon içindeki tetik kareleri (kare sayısına oran): atış/vuruş ve yere basma. */
export const ANIM_CUES = { attack: 0.5, steps: [0, 0.5] } as const;

export const CHAMPION_SOUNDS: Readonly<Record<string, SoundProfile>> = {
  okcu: { shot: 'arrowShot', impact: 'arrowImpact' },
  buyucu: { shot: 'spellCast', impact: 'spellImpact' },
  dev: { swing: 'giantHit', step: 'giantStep', stepShake: true, charge: 'giantRoar' },
  barbar: { charge: 'barbarianCharge' },
  goblin: { charge: 'goblinCharge', step: 'goblinStep', run: 'goblin_run' },
};

export const BEHAVIOR_SOUNDS: Readonly<Record<Behavior, SoundProfile>> = {
  ranged: { shot: 'arrowShot', impact: 'arrowImpact' },
  aoe: { shot: 'spellCast', impact: 'spellImpact' },
  tank: { swing: 'giantHit', step: 'giantStep', stepShake: true, charge: 'giantRoar' },
  melee: { charge: 'barbarianCharge' },
  raider: { charge: 'goblinCharge', step: 'goblinStep', run: 'goblin_run' },
};

export function soundProfile(
  championId: string,
  champions: Readonly<Record<string, { behavior: Behavior }>> = balance.champions,
): SoundProfile {
  const own = CHAMPION_SOUNDS[championId];
  if (own) return own;
  const behavior = champions[championId]?.behavior;
  return behavior ? BEHAVIOR_SOUNDS[behavior] : {};
}

/** Oranı kare sırasına çevirir (0 tabanlı). */
export function cueFrame(frames: number, ratio: number): number {
  return Math.max(0, Math.min(frames - 1, Math.round(ratio * frames)));
}
