/** Arka planda da çalışan zamanlayıcı (setTimeout; rAF sekme arkadayken durur). */
export interface DeadlineTimer {
  set(callback: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export const browserTimer: DeadlineTimer = {
  set: (cb, ms) => setTimeout(cb, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

/**
 * Baskın son anı: endsAt - leadMs'de onDue çağrılır (geçtiyse hemen). Online'da sunucu süresi
 * dolmadan komutların gönderilmesi için. Dönen fonksiyon iptal eder.
 */
export function scheduleDeadline(
  endsAt: number,
  now: number,
  leadMs: number,
  onDue: () => void,
  timer: DeadlineTimer = browserTimer,
): () => void {
  const handle = timer.set(onDue, Math.max(0, endsAt - leadMs - now));
  return () => timer.clear(handle);
}
