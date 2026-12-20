import { noise, Priority, tone, voice, type Formant, type Recipe } from './synth';

/**
 * Karakter sesleri (kodda üretilir). Hangi şampiyonun hangi sesi kullandığı
 * championSounds.ts'te; burada yalnızca sesin kendisi.
 */
export type CharacterSoundId =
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

/** "a" ve "i" ünlülerinin formantları (Hz, keskinlik, kazanç). */
const VOWEL_A: readonly Formant[] = [
  { freq: 730, q: 6, gain: 1 },
  { freq: 1090, q: 8, gain: 0.5 },
  { freq: 2440, q: 10, gain: 0.2 },
];
const VOWEL_O: readonly Formant[] = [
  { freq: 450, q: 6, gain: 1 },
  { freq: 800, q: 8, gain: 0.45 },
  { freq: 2500, q: 10, gain: 0.12 },
];
const VOWEL_I: readonly Formant[] = [
  { freq: 300, q: 5, gain: 0.8 },
  { freq: 2300, q: 10, gain: 0.7 },
  { freq: 3000, q: 12, gain: 0.35 },
];

/** Goblin nidasının heceleri: her hece biraz daha tiz (kıkırdama). */
const GOBLIN_SYLLABLES = [
  { f0: 520, delayMs: 0 },
  { f0: 580, delayMs: 105 },
  { f0: 640, delayMs: 200 },
  { f0: 600, delayMs: 300 },
] as const;

export const CHARACTER_RECIPES: Record<CharacterSoundId, Recipe> = {
  /** Okçu atışı: hafif, kısa, tizden pese inen ıslık. */
  arrowShot: {
    layers: [tone('sine', 2600, 900, 180, 0.06), noise('highpass', 6000, 3000, 120, 0.03)],
    limit: { windowMs: 120, max: 2 },
    pitchCents: 150,
    priority: Priority.combat,
  },
  /** Ok isabeti: küçük tok vuruş. */
  arrowImpact: {
    layers: [tone('sine', 300, 120, 60, 0.12), noise('bandpass', 1300, 900, 40, 0.08, 0, 2)],
    limit: { windowMs: 90, max: 2 },
    pitchCents: 120,
    priority: Priority.combat,
  },
  /** Büyücü atışı: parıltılı, yükselen büyü. */
  spellCast: {
    layers: [
      tone('sine', 500, 1500, 260, 0.07),
      tone('triangle', 1500, 3000, 200, 0.035, 40),
      tone('sine', 2400, 3600, 70, 0.03, 120),
      tone('sine', 3000, 4200, 70, 0.025, 190),
    ],
    limit: { windowMs: 150, max: 2 },
    pitchCents: 100,
    priority: Priority.combat,
  },
  /** Büyü isabeti: yumuşak, yankılı patlama. */
  spellImpact: {
    layers: [noise('lowpass', 1200, 200, 300, 0.18), tone('sine', 160, 60, 250, 0.12)],
    limit: { windowMs: 150, max: 2 },
    pitchCents: 80,
    priority: Priority.combat,
    echo: { delayMs: 110, feedback: 0.35, mix: 0.35 },
  },
  /** Dev adımı: derin, kısa yer gümbürtüsü. */
  giantStep: {
    // 40-70 Hz küçük hoparlörde duyulmaz: 120-180 Hz tok vuruş ve toprak sesi taşır.
    layers: [
      tone('sine', 70, 40, 150, 0.2),
      tone('triangle', 180, 110, 90, 0.16),
      noise('lowpass', 700, 150, 120, 0.16),
    ],
    limit: { windowMs: 80, max: 2 },
    pitchCents: 60,
    // Az sayıda dev var; kalabalıkta adım payına (eşzamanlı sesin %40'ı) takılmasın.
    priority: Priority.charge,
  },
  /** Dev vuruşu: diğerlerinden ağır. */
  giantHit: {
    layers: [
      tone('sine', 110, 40, 260, 0.25),
      noise('lowpass', 900, 150, 220, 0.25),
      tone('square', 90, 50, 120, 0.06),
    ],
    limit: { windowMs: 120, max: 2 },
    pitchCents: 80,
    priority: Priority.combat,
  },
  /** Barbar hücumu: grup halinde kalın "haaa". */
  barbarianCharge: {
    layers: [
      voice({
        f0: 120,
        f0End: 104,
        formants: VOWEL_A,
        voices: 4,
        detuneCents: 70,
        spreadMs: 90,
        ms: 700,
        gain: 0.1,
        breath: 0.04,
      }),
    ],
    limit: { windowMs: 250, max: 2 },
    pitchCents: 60,
    priority: Priority.charge,
  },
  /** Goblin hücumu: ince, hızlı, kıkırdamalı "yi-yi-yi". */
  goblinCharge: {
    layers: GOBLIN_SYLLABLES.map(({ f0, delayMs }) =>
      voice({
        f0,
        f0End: f0 * 1.08,
        formants: VOWEL_I,
        voices: 3,
        detuneCents: 80,
        spreadMs: 25,
        ms: 85,
        gain: 0.07,
        breath: 0.02,
        delayMs,
      }),
    ),
    limit: { windowMs: 250, max: 2 },
    pitchCents: 120,
    priority: Priority.charge,
  },
  /** Goblin adımı: hafif, seri pıtırtı. */
  goblinStep: {
    layers: [noise('bandpass', 2600, 2000, 40, 0.08, 0, 3), tone('triangle', 900, 600, 25, 0.04)],
    limit: { windowMs: 60, max: 2 },
    pitchCents: 200,
    priority: Priority.combat,
  },
  /** Dev kükremesi: kalın, uzun "ooo" (dev_roar dosyası yoksa). */
  giantRoar: {
    layers: [
      voice({
        f0: 80,
        f0End: 62,
        formants: VOWEL_O,
        voices: 3,
        detuneCents: 50,
        spreadMs: 60,
        ms: 900,
        gain: 0.12,
        breath: 0.05,
      }),
      noise('lowpass', 500, 150, 700, 0.06),
    ],
    limit: { windowMs: 400, max: 1 },
    pitchCents: 50,
    priority: Priority.charge,
  },
};
