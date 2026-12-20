import type { Tick, Vec2 } from '@microwars/shared';

/**
 * Yetenek (meteor) hedefleme durumu (saf, Phaser'sız). Hak, kendi takımının 'cast' olayı
 * görülünce düşer; gönderilen komut olay gelene veya sunucu reddedene kadar bekler.
 * Sim hak bitmiş/arena dışı komutu sessizce yok sayar; bu yüzden bekleme bir süre sonra kendiliğinden açılır.
 */
export interface AbilityTargeting {
  readonly charges: number;
  /** Görülen kendi 'cast' olayı sayısı. */
  readonly used: number;
  readonly aiming: boolean;
  /** Gönderim zamanı (ms); bekleme yoksa null. */
  readonly pendingSince: number | null;
}

export type AbilityButtonState = 'ready' | 'aiming' | 'pending' | 'empty';

/** Bırakılan noktanın sonucu: arena dünya koordinatında hedef veya iptal. */
export type DropResult = { kind: 'cast'; target: Vec2 } | { kind: 'cancel' };

export interface ArenaBounds {
  width: number;
  height: number;
}

export function createTargeting(charges: number): AbilityTargeting {
  return { charges, used: 0, aiming: false, pendingSince: null };
}

export function remainingCharges(s: AbilityTargeting): number {
  return Math.max(0, s.charges - s.used);
}

export function buttonState(s: AbilityTargeting): AbilityButtonState {
  if (s.aiming) return 'aiming';
  if (s.pendingSince !== null) return 'pending';
  return remainingCharges(s) > 0 ? 'ready' : 'empty';
}

/** Butondan sürükleme yalnızca hak varken ve bekleme yokken başlar. */
export function startAim(s: AbilityTargeting): AbilityTargeting {
  return buttonState(s) === 'ready' ? { ...s, aiming: true } : s;
}

/** Sürükleme oyun alanından çıktı vb.: gönderilmeden kapanır. */
export function cancelAim(s: AbilityTargeting): AbilityTargeting {
  return s.aiming ? { ...s, aiming: false } : s;
}

/** Sim'in kabul ettiği alan: arena sınırları dahil (sim bu dışını yok sayar). */
export function isInsideArena(p: Vec2, arena: ArenaBounds): boolean {
  return p.x >= 0 && p.x <= arena.width && p.y >= 0 && p.y <= arena.height;
}

/** Alt şeride veya arena dışına bırakmak iptaldir. */
export function isValidTarget(world: Vec2, overStrip: boolean, arena: ArenaBounds): boolean {
  return !overStrip && isInsideArena(world, arena);
}

/** Sürükleme biter: geçerliyse gönderim beklemesi başlar, değilse yalnızca hedefleme kapanır. */
export function drop(
  s: AbilityTargeting,
  world: Vec2,
  overStrip: boolean,
  arena: ArenaBounds,
  now: number,
): { state: AbilityTargeting; result: DropResult } {
  if (!s.aiming) return { state: s, result: { kind: 'cancel' } };
  if (!isValidTarget(world, overStrip, arena)) {
    return { state: { ...s, aiming: false }, result: { kind: 'cancel' } };
  }
  return {
    state: { ...s, aiming: false, pendingSince: now },
    result: { kind: 'cast', target: { x: world.x, y: world.y } },
  };
}

/** Kendi takımının 'cast' olayı: hak düşer, bekleme biter. */
export function onOwnCast(s: AbilityTargeting): AbilityTargeting {
  return { ...s, used: s.used + 1, pendingSince: null };
}

/** Sunucu reddetti: hak düşmeden buton geri açılır. */
export function onRejected(s: AbilityTargeting): AbilityTargeting {
  return s.pendingSince === null ? s : { ...s, pendingSince: null };
}

/** Olay gelmeden süre dolduysa (sessiz red) buton geri açılır. */
export function expirePending(
  s: AbilityTargeting,
  now: number,
  timeoutMs: number,
): AbilityTargeting {
  if (s.pendingSince === null || now - s.pendingSince < timeoutMs) return s;
  return { ...s, pendingSince: null };
}

/** Uyarı dairesinin dolma oranı (0-1): cast tick'inden delay tick'i boyunca, çizilen tick'e göre. */
export function warningProgress(renderTick: number, castTick: Tick, delayTicks: number): number {
  if (delayTicks <= 0) return 1;
  return Math.min(1, Math.max(0, (renderTick - castTick) / delayTicks));
}

/** Maça dönünce saklanan kullanılmış hak geri yüklenir (0..charges); kullanılmış hak geri gelmez. */
export function restoreUsed(s: AbilityTargeting, used: number): AbilityTargeting {
  const clamped = Math.min(s.charges, Math.max(0, Math.floor(used)));
  return { ...s, used: Math.max(s.used, clamped) };
}
