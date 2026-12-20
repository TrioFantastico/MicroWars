import type { FrameUnit, Team } from '@microwars/shared';

export interface TeamSummary {
  /** Slot başına yaşayan asker sayısı. */
  alive: number[];
  /**
   * Slot oranlarının ortalaması (0-1): her slotta kalan toplam can / başlangıç toplam canı.
   * Süre dolunca zafer kuralının topladığı oranlarla aynı ölçü; yalnızca gösterim.
   */
  hpRatio: number;
}

/** Şampiyonun başlangıç ölçüsü (balance.champions kaydından gereken alanlar). */
export interface ChampionSize {
  capacity: number;
  hp: number;
}

/**
 * Slot başına başlangıç toplam canı: kapasite x balance canı. İlk kareden alınmaz; savaşın
 * ortasında maça dönülünce ilk kare başlangıç değildir. Bilinmeyen şampiyon 0.
 */
export function squadStartHp(
  squad: readonly string[],
  champions: Readonly<Record<string, ChampionSize | undefined>>,
): number[] {
  return squad.map((id) => {
    const c = champions[id];
    return c ? c.capacity * c.hp : 0;
  });
}

/**
 * Bir takımın karedeki durumu (alt şerit için). Ölen birim kareden çıksa da oran,
 * saklanan başlangıç canına göre doğru kalır. Başlangıç canı 0 olan slot 0 sayılır.
 */
export function teamSummary(
  units: readonly FrameUnit[],
  team: Team,
  startHp: readonly number[],
): TeamSummary {
  const slotCount = startHp.length;
  const alive = new Array<number>(slotCount).fill(0);
  const hp = new Array<number>(slotCount).fill(0);
  for (const u of units) {
    if (u.team !== team || u.state === 'dead' || u.slot >= slotCount) continue;
    alive[u.slot]! += 1;
    hp[u.slot]! += u.hp;
  }
  let sum = 0;
  startHp.forEach((start, slot) => {
    if (start > 0) sum += hp[slot]! / start;
  });
  return { alive, hpRatio: slotCount > 0 ? sum / slotCount : 0 };
}
