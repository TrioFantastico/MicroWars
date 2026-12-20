// Meydan ve baskın motorlarının ortak yerleşim/ayrışma yardımcıları.
import type { Balance, Team } from '@microwars/shared';

export interface Point {
  x: number;
  y: number;
}

/** Tick başı görüntüsündeki konum; ölü (veya sahaya inmemiş) birim ayrışmaya katılmaz. */
export interface SnapshotPoint extends Point {
  alive: boolean;
}

/**
 * Bir grubun count askerini grup noktasında ortalanmış, spacing aralıklı ızgaraya açan konumlar.
 * Izgaranın ilk sırası rowDirection 1 ise üstte (y küçük), -1 ise altta.
 */
export function gridPositions(
  center: Point,
  count: number,
  spacing: number,
  rowDirection: 1 | -1,
): Point[] {
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const positions: Point[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    positions.push({
      x: center.x + (col - (cols - 1) / 2) * spacing,
      y: center.y + rowDirection * (row - (rows - 1) / 2) * spacing,
    });
  }
  return positions;
}

/**
 * Grup dizilişi: bir grubun count biriminin konumları (meydan yerleşimi, baskın bırakması ve istemci
 * önizlemesi için tek kaynak). İmza: `groupFormation(center, count, team, balance): Point[]`.
 * Birimler center'da ortalanmış, 2·balance.battle.unitRadius aralıklı ızgaraya dizilir:
 * ceil(sqrt(count)) sütun, satırlar soldan sağa dolar; dönüş sırası birimlerin id sırasıdır (i. eleman
 * gruptaki i. birim). Takım 0'da ızgaranın ilk sırası üstte (y küçük). Takım 1'de sıra aynıdır ve x
 * değerleri değişmez, yalnız ızgara y'de ters açılır: ilk sıra altta (y büyük). Yani takım 1'in i.
 * konumu, takım 0'ın i. konumunun center.y'ye göre aynasıdır: (x, 2·center.y − y). Dikey arenada iki
 * takımda da ilk sıra düşmana bakan öndedir. Baskında saldıran takım 0 dizilişini kullanır. Son sıra
 * eksikse sola yaslanır; köy/arena sınırına kırpma yapmaz (çağıran yapar).
 */
export function groupFormation(
  center: Point,
  count: number,
  team: Team,
  balance: Balance,
): Point[] {
  return gridPositions(center, count, balance.battle.unitRadius * 2, team === 0 ? 1 : -1);
}

/**
 * Görüntüde üst üste binen canlı birimleri fark vektörü boyunca eşit iter (units ve snap aynı sırada).
 * Sıfır mesafede sabit yön: küçük sıra -x, büyük sıra +x.
 */
export function separate(units: Point[], snap: readonly SnapshotPoint[], radius: number): void {
  const minDist = 2 * radius;
  for (let i = 0; i < units.length; i++) {
    const pa = snap[i]!;
    if (!pa.alive) continue;
    for (let j = i + 1; j < units.length; j++) {
      const pb = snap[j]!;
      if (!pb.alive) continue;
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDist * minDist) continue;
      const dist = Math.sqrt(distSq);
      const nx = dist === 0 ? 1 : dx / dist;
      const ny = dist === 0 ? 0 : dy / dist;
      const push = (minDist - dist) / 2;
      const a = units[i]!;
      const b = units[j]!;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
    }
  }
}
