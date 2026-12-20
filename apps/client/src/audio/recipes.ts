import { IMPACT_RECIPES } from '../effects/impactConfig';
import { CHARACTER_RECIPES } from './characterRecipes';
import { noise, Priority, tone, type Echo, type Recipe, type SoundLimit } from './synth';

export * from './synth';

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
  | 'death'
  | 'meteorFall'
  | 'meteorImpact'
  | 'buildingCollapse'
  | 'loot'
  | 'victory'
  | 'defeat'
  | 'raidAlert'
  | 'arrowShot'
  | 'arrowImpact'
  | 'spellCast'
  | 'spellImpact'
  | 'giantStep'
  | 'giantHit'
  | 'barbarianCharge'
  | 'goblinCharge'
  | 'goblinStep'
  | 'giantRoar';

/** Notalar (Hz). */
const C5 = 523;
const E5 = 659;
const G5 = 784;
const C6 = 1047;
const G4 = 392;
const E4 = 330;
const C4 = 262;

export const ONCE: SoundLimit = { windowMs: 250, max: 1 };

export const RECIPES: Record<SoundId, Recipe> = {
  ...CHARACTER_RECIPES,
  ...IMPACT_RECIPES,
  button: {
    layers: [tone('triangle', 880, 660, 50, 0.14)],
    limit: ONCE,
    pitchCents: 0,
    priority: Priority.major,
  },
  place: {
    layers: [tone('triangle', 320, 180, 80, 0.16), noise('lowpass', 900, 300, 70, 0.12)],
    limit: { windowMs: 80, max: 2 },
    pitchCents: 80,
    priority: Priority.combat,
  },
  ready: {
    layers: [tone('triangle', C5, C5, 110, 0.16), tone('triangle', G5, G5, 160, 0.16, 100)],
    limit: ONCE,
    pitchCents: 0,
    priority: Priority.major,
  },
  battleStart: {
    layers: [
      tone('sawtooth', 196, 196, 260, 0.09),
      tone('sawtooth', 294, 294, 420, 0.09, 220),
      noise('lowpass', 400, 120, 300, 0.12),
    ],
    limit: { windowMs: 1000, max: 1 },
    pitchCents: 0,
    priority: Priority.major,
  },
  hit: {
    layers: [noise('bandpass', 2200, 700, 60, 0.22), tone('square', 170, 90, 50, 0.07)],
    limit: { windowMs: 90, max: 3 },
    pitchCents: 150,
    priority: Priority.combat,
  },
  arrow: {
    layers: [noise('highpass', 5000, 2500, 110, 0.1)],
    limit: { windowMs: 100, max: 2 },
    pitchCents: 120,
    priority: Priority.combat,
  },
  death: {
    layers: [tone('square', 240, 70, 180, 0.08), noise('lowpass', 700, 150, 160, 0.1)],
    limit: { windowMs: 120, max: 2 },
    pitchCents: 150,
    priority: Priority.combat,
  },
  loot: {
    layers: [tone('sine', 1320, 1320, 60, 0.1), tone('sine', 1760, 1760, 90, 0.1, 60)],
    limit: { windowMs: 120, max: 2 },
    pitchCents: 60,
    priority: Priority.combat,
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
    priority: Priority.major,
  },
  defeat: {
    layers: [
      tone('triangle', G4, G4, 300, 0.15),
      tone('triangle', E4, E4, 300, 0.15, 220),
      tone('triangle', C4, C4 * 0.94, 600, 0.15, 440),
    ],
    limit: { windowMs: 2000, max: 1 },
    pitchCents: 0,
    priority: Priority.major,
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
    priority: Priority.major,
  },
};

/** Tarifin toplam süresi (ms): en geç biten katman (+ yankı kuyruğu). */
export function recipeDurationMs(recipe: Recipe): number {
  const dry = Math.max(0, ...recipe.layers.map((l) => (l.delayMs ?? 0) + l.ms));
  return dry + echoTailMs(recipe.echo);
}

/** Yankının duyulur kuyruğu: geri besleme ~%1'e inene kadar. */
export function echoTailMs(echo: Echo | undefined): number {
  if (!echo || echo.feedback <= 0) return 0;
  const repeats = Math.ceil(Math.log(0.01) / Math.log(Math.min(echo.feedback, 0.95)));
  return echo.delayMs * repeats;
}
