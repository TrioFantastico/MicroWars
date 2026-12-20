/**
 * Kodda üretilen kısa sesler (WebAudio). Dosya indirilmez, telifli ses yok.
 * Değerler görsel/işitsel sabit (oyun değeri değil): frekans Hz, süre ms, kazanç 0-1.
 */

export type SoundId =
  | 'button'
  | 'place'
  | 'ready'
  | 'battleStart'
  | 'hit'
  | 'arrow'
  | 'spell'
  | 'death'
  | 'meteorFall'
  | 'meteorImpact'
  | 'buildingCollapse'
  | 'loot'
  | 'victory'
  | 'defeat'
  | 'raidAlert';

export interface ToneLayer {
  kind: 'tone';
  wave: OscillatorType;
  from: number;
  to: number;
  ms: number;
  gain: number;
  delayMs?: number;
}

export interface NoiseLayer {
  kind: 'noise';
  filter: BiquadFilterType;
  from: number;
  to: number;
  ms: number;
  gain: number;
  delayMs?: number;
}

export type Layer = ToneLayer | NoiseLayer;

export interface SoundLimit {
  /** Bu pencerede (ms) en fazla max kez çalar. */
  windowMs: number;
  max: number;
}

export interface Recipe {
  layers: readonly Layer[];
  limit: SoundLimit;
  /** Her çalışta rastgele ±cent perde farkı (0: yok). */
  pitchCents: number;
}

const tone = (
  wave: OscillatorType,
  from: number,
  to: number,
  ms: number,
  gain: number,
  delayMs = 0,
): ToneLayer => ({ kind: 'tone', wave, from, to, ms, gain, delayMs });

const noise = (
  filter: BiquadFilterType,
  from: number,
  to: number,
  ms: number,
  gain: number,
  delayMs = 0,
): NoiseLayer => ({ kind: 'noise', filter, from, to, ms, gain, delayMs });

/** Notalar (Hz). */
const C5 = 523;
const E5 = 659;
const G5 = 784;
const C6 = 1047;
const G4 = 392;
const E4 = 330;
const C4 = 262;

const ONCE: SoundLimit = { windowMs: 250, max: 1 };

export const RECIPES: Record<SoundId, Recipe> = {
  button: { layers: [tone('triangle', 880, 660, 50, 0.14)], limit: ONCE, pitchCents: 0 },
  place: {
    layers: [tone('triangle', 320, 180, 80, 0.16), noise('lowpass', 900, 300, 70, 0.12)],
    limit: { windowMs: 80, max: 2 },
    pitchCents: 80,
  },
  ready: {
    layers: [tone('triangle', C5, C5, 110, 0.16), tone('triangle', G5, G5, 160, 0.16, 100)],
    limit: ONCE,
    pitchCents: 0,
  },
  battleStart: {
    layers: [
      tone('sawtooth', 196, 196, 260, 0.09),
      tone('sawtooth', 294, 294, 420, 0.09, 220),
      noise('lowpass', 400, 120, 300, 0.12),
    ],
    limit: { windowMs: 1000, max: 1 },
    pitchCents: 0,
  },
  hit: {
    layers: [noise('bandpass', 2200, 700, 60, 0.22), tone('square', 170, 90, 50, 0.07)],
    limit: { windowMs: 90, max: 3 },
    pitchCents: 150,
  },
  arrow: {
    layers: [noise('highpass', 5000, 2500, 110, 0.1)],
    limit: { windowMs: 100, max: 2 },
    pitchCents: 120,
  },
  spell: {
    layers: [tone('sine', 600, 1300, 200, 0.1), tone('triangle', 900, 1800, 160, 0.06, 40)],
    limit: { windowMs: 150, max: 2 },
    pitchCents: 100,
  },
  death: {
    layers: [tone('square', 240, 70, 180, 0.08), noise('lowpass', 700, 150, 160, 0.1)],
    limit: { windowMs: 120, max: 2 },
    pitchCents: 150,
  },
  meteorFall: {
    layers: [tone('sine', 1400, 300, 900, 0.12)],
    limit: { windowMs: 300, max: 2 },
    pitchCents: 50,
  },
  meteorImpact: {
    layers: [noise('lowpass', 1400, 90, 750, 0.45), tone('sine', 90, 30, 500, 0.4)],
    limit: { windowMs: 200, max: 2 },
    pitchCents: 50,
  },
  buildingCollapse: {
    layers: [noise('lowpass', 700, 80, 950, 0.4), tone('sine', 65, 35, 600, 0.35)],
    limit: { windowMs: 200, max: 2 },
    pitchCents: 80,
  },
  loot: {
    layers: [tone('sine', 1320, 1320, 60, 0.1), tone('sine', 1760, 1760, 90, 0.1, 60)],
    limit: { windowMs: 120, max: 2 },
    pitchCents: 60,
  },
  victory: {
    layers: [
      tone('triangle', C5, C5, 200, 0.15),
      tone('triangle', E5, E5, 200, 0.15, 120),
      tone('triangle', G5, G5, 200, 0.15, 240),
      tone('triangle', C6, C6, 450, 0.15, 360),
    ],
    limit: { windowMs: 2000, max: 1 },
    pitchCents: 0,
  },
  defeat: {
    layers: [
      tone('triangle', G4, G4, 300, 0.15),
      tone('triangle', E4, E4, 300, 0.15, 220),
      tone('triangle', C4, C4 * 0.94, 600, 0.15, 440),
    ],
    limit: { windowMs: 2000, max: 1 },
    pitchCents: 0,
  },
  raidAlert: {
    layers: [
      tone('square', 880, 880, 110, 0.08),
      tone('square', 660, 660, 110, 0.08, 140),
      tone('square', 880, 880, 110, 0.08, 280),
      tone('square', 660, 660, 160, 0.08, 420),
    ],
    limit: { windowMs: 2000, max: 1 },
    pitchCents: 0,
  },
};

/** Tarifin toplam süresi (ms): en geç biten katman. */
export function recipeDurationMs(recipe: Recipe): number {
  return Math.max(0, ...recipe.layers.map((l) => (l.delayMs ?? 0) + l.ms));
}
