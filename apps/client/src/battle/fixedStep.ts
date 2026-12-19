/**
 * Sabit adım biriktiricisi (saf). Geçen süreyi biriktirir, kaç adım işleneceğini döner.
 * Sekme arka plandan dönünce büyük dt gelir: en fazla maxSteps işlenir, fazlası atılır
 * (yakalamaya çalışıp donmak yerine yavaşlar).
 */
export interface StepResult {
  steps: number;
  accumulator: number;
}

export function advanceFixedStep(
  accumulator: number,
  dtMs: number,
  stepMs: number,
  maxSteps: number,
): StepResult {
  const total = accumulator + Math.max(0, dtMs);
  const due = Math.floor(total / stepMs);
  if (due <= maxSteps) return { steps: due, accumulator: total - due * stepMs };
  return { steps: maxSteps, accumulator: total % stepMs };
}
