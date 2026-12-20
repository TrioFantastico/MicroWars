import type { Balance, Team, Vec2 } from '@microwars/shared';
import { groupFormation } from '@microwars/sim';

/**
 * Yerleşim önizlemesindeki asker konumları: sim'in dizilişi (groupFormation) ve sim'in arena
 * kırpmasının aynısı (battle/engine clampToArena: her eksende [r, ölçü - r]). Sim birimleri
 * kırpmadan oluşturur, kırpma her tick sonunda uygulanır; taşmayan grupta önizleme sim'in
 * oluşturduğu konumla birebir, taşanda ilk karedeki sınır konumuyla aynıdır.
 */
export function previewFormation(
  center: Vec2,
  count: number,
  team: Team,
  arena: { width: number; height: number },
  balance: Balance,
): Vec2[] {
  const r = balance.battle.unitRadius;
  return groupFormation(center, count, team, balance).map((p) => ({
    x: Math.min(arena.width - r, Math.max(r, p.x)),
    y: Math.min(arena.height - r, Math.max(r, p.y)),
  }));
}
