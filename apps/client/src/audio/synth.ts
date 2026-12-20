/** Ses sentezi tipleri ve tarif yardımcıları (WebAudio'dan bağımsız, saf veri). */

/**
 * Öncelik: kalabalıkta önce düşük öncelikli sesler kısılır (adımlar ilk). major sesler
 * (meteor, bina, arayüz) her zaman çalar ve kısmadan (duck) etkilenmez.
 */
export const Priority = { step: 0, combat: 1, charge: 2, major: 3 } as const;
export type Priority = (typeof Priority)[keyof typeof Priority];

interface LayerBase {
  ms: number;
  gain: number;
  delayMs?: number;
  /** true: ses süre boyunca giderek yükselir, sonda kısa iniş (düşen meteor ıslığı). */
  swell?: boolean;
}

export interface ToneLayer extends LayerBase {
  kind: 'tone';
  wave: OscillatorType;
  from: number;
  to: number;
}

export interface NoiseLayer extends LayerBase {
  kind: 'noise';
  filter: BiquadFilterType;
  from: number;
  to: number;
  /** Filtre keskinliği (varsayılan WebAudio değeri). */
  q?: number;
}

export interface Formant {
  freq: number;
  q: number;
  gain: number;
}

/**
 * Sentez nida: birkaç kalın testere sesi (her biri biraz farklı perde ve gecikme) formant
 * filtrelerinden geçer, üstüne nefes gürültüsü. Tek ses robot gibi duyulmasın diye çok ses.
 */
export interface VoiceLayer extends LayerBase {
  kind: 'voice';
  f0: number;
  f0End: number;
  formants: readonly Formant[];
  voices: number;
  /** Sesler arası en fazla perde farkı (±cent) ve başlangıç farkı (ms). */
  detuneCents: number;
  spreadMs: number;
  /** Nefes gürültüsü kazancı. */
  breath: number;
}

export type Layer = ToneLayer | NoiseLayer | VoiceLayer;

export interface SoundLimit {
  /** Bu pencerede (ms) en fazla max kez çalar. */
  windowMs: number;
  max: number;
}

/** Vuruş, ok, büyü ve ölüm: aynı ses en erken bu arayla yinelenir (kalabalıkta üst üste binmez). */
export const HIT_LIMIT: SoundLimit = { windowMs: 120, max: 1 };

export interface Echo {
  delayMs: number;
  feedback: number;
  mix: number;
}

export interface Recipe {
  layers: readonly Layer[];
  limit: SoundLimit;
  /** Her çalışta rastgele ±cent perde farkı (0: yok). */
  pitchCents: number;
  priority: Priority;
  /** Yankı (büyü patlaması gibi). */
  echo?: Echo;
}

export const tone = (
  wave: OscillatorType,
  from: number,
  to: number,
  ms: number,
  gain: number,
  delayMs = 0,
  swell = false,
): ToneLayer => ({ kind: 'tone', wave, from, to, ms, gain, delayMs, swell });

export const noise = (
  filter: BiquadFilterType,
  from: number,
  to: number,
  ms: number,
  gain: number,
  delayMs = 0,
  q?: number,
): NoiseLayer => ({ kind: 'noise', filter, from, to, ms, gain, delayMs, q });

export const voice = (v: Omit<VoiceLayer, 'kind'>): VoiceLayer => ({ kind: 'voice', ...v });
