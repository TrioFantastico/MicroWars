import type { SoundId } from './recipes';

/**
 * Dosya sesleri: public/assets/sounds/<ad>.mp3 (ve isteğe bağlı <ad>_2, <ad>_3). Dosya varsa
 * o çalar, yoksa aynı SoundId'nin sentez tarifi. Yakın vuruş sesleri (hit, giantHit) bilerek
 * dosyasız: kısa ve tok sentez korunur.
 */
export const ONE_SHOT_FILES = {
  arrow_shot: 'arrowShot',
  arrow_hit: 'arrowImpact',
  magic_cast: 'spellCast',
  magic_hit: 'spellImpact',
  barbar_charge: 'barbarianCharge',
  goblin_charge: 'goblinCharge',
  dev_step: 'giantStep',
  dev_roar: 'giantRoar',
  war_horn: 'battleStart',
  meteor_fall: 'meteorFall',
  meteor_impact: 'meteorImpact',
  collapse: 'buildingCollapse',
} as const satisfies Record<string, SoundId>;

/** Döngü sesleri (sentez karşılığı yok: goblin_run yoksa adım sentezi, battle_loop yoksa sessiz). */
export const LOOP_FILES = ['goblin_run', 'battle_loop'] as const;

export type OneShotFile = keyof typeof ONE_SHOT_FILES;
export type LoopFile = (typeof LOOP_FILES)[number];
export type SoundFileName = OneShotFile | LoopFile;

export const SOUND_FILE_NAMES: readonly SoundFileName[] = [
  ...(Object.keys(ONE_SHOT_FILES) as OneShotFile[]),
  ...LOOP_FILES,
];

/** Bir adın en fazla bu kadar çeşidi denenir (<ad>, <ad>_2, <ad>_3). */
export const MAX_VARIANTS = 3;
const SOUND_DIR = 'assets/sounds/';

/**
 * Düzey eşitleme: dosyanın sesli kısmının RMS'i bu değere çekilir, sonra sesin rolüne göre
 * FILE_LEVEL ile çarpılır. Kazanç [min, max] arasında kalır (sessize yakın dosya patlamasın).
 */
export const LEVEL = {
  targetRms: 0.12,
  minGain: 0.2,
  maxGain: 6,
  /** Baştaki sessizlik eşiği (tam ölçeğin oranı, ~-40 dB) ve eşikten önce bırakılan pay (s). */
  silence: 0.01,
  preRollS: 0.005,
} as const;

/** Rol düzeyi (eşitlenmiş dosyaya çarpan); listede olmayan 1. */
export const FILE_LEVEL: Partial<Record<SoundFileName, number>> = {
  arrow_shot: 0.6,
  arrow_hit: 0.7,
  magic_cast: 0.7,
  magic_hit: 0.8,
  goblin_run: 0.3,
  dev_step: 0.55,
  meteor_impact: 1.3,
  collapse: 1.2,
};

/** <ad>.mp3, <ad>_2.mp3, <ad>_3.mp3 (BASE_URL'e göre). */
export function variantUrls(name: SoundFileName, base = ''): string[] {
  return Array.from(
    { length: MAX_VARIANTS },
    (_, i) => `${base}${SOUND_DIR}${name}${i === 0 ? '' : `_${i + 1}`}.mp3`,
  );
}

/** Yanıt gerçekten ses mi (Vite olmayan dosyaya 200 + index.html döndürür). */
export function isAudioResponse(ok: boolean, contentType: string | null): boolean {
  if (!ok) return false;
  const type = (contentType ?? '').toLowerCase();
  return !type.includes('text/') && !type.includes('json');
}

/** İlk sesli örneğin konumu (s), payı düşülmüş; hep sessizse 0. */
export function leadingSilenceS(
  channels: readonly Float32Array[],
  sampleRate: number,
  threshold: number = LEVEL.silence,
  preRollS: number = LEVEL.preRollS,
): number {
  const length = Math.min(...channels.map((c) => c.length));
  for (let i = 0; i < length; i++) {
    for (const c of channels) {
      if (Math.abs(c[i]!) > threshold) return Math.max(0, i / sampleRate - preRollS);
    }
  }
  return 0;
}

/** startS'ten sonrasının RMS'i (0-1). */
export function soundRms(
  channels: readonly Float32Array[],
  sampleRate: number,
  startS: number,
): number {
  let sum = 0;
  let n = 0;
  const from = Math.floor(startS * sampleRate);
  for (const c of channels) {
    for (let i = from; i < c.length; i++) sum += c[i]! * c[i]!;
    n += Math.max(0, c.length - from);
  }
  return n > 0 ? Math.sqrt(sum / n) : 0;
}

/** startS'ten sonrasının RMS'ine göre eşitleme kazancı. */
export function levelGain(
  channels: readonly Float32Array[],
  sampleRate: number,
  startS: number,
): number {
  return gainForRms(soundRms(channels, sampleRate, startS));
}

/** RMS → eşitleme kazancı (üst/alt sınırlı). */
export function gainForRms(rms: number): number {
  if (!(rms > 0)) return 1;
  return Math.max(LEVEL.minGain, Math.min(LEVEL.maxGain, LEVEL.targetRms / rms));
}

/** rand ∈ [0, 1) ile çeşitlerden biri. */
export function pickVariant<T>(items: readonly T[], rand: number): T | undefined {
  if (items.length === 0) return undefined;
  return items[Math.min(items.length - 1, Math.floor(rand * items.length))];
}

/** SoundId → dosya adı (varsa). */
export function fileForSound(id: SoundId): OneShotFile | undefined {
  return (Object.keys(ONE_SHOT_FILES) as OneShotFile[]).find((n) => ONE_SHOT_FILES[n] === id);
}

/**
 * Meteor gibi belli bir anda bitmesi gereken ses: uzun dosya baştan kırpılır, kısa dosya
 * gecikmeyle başlar. Döner: başlama gecikmesi ve dosya içi başlangıç (s).
 */
export function alignEnd(
  offsetS: number,
  durationS: number,
  targetS: number,
): { delayS: number; offsetS: number } {
  const usable = durationS - offsetS;
  if (usable >= targetS) return { delayS: 0, offsetS: durationS - targetS };
  return { delayS: targetS - usable, offsetS };
}
