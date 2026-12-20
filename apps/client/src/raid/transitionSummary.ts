import type { ChampionId, TransitionResult } from '@microwars/shared';

/** Geçiş ekranında bir slotun satırı (yalnızca gösterim; değerler sim'in sonucundan). */
export interface TransitionRow {
  slot: number;
  championId: ChampionId;
  /** Savaştan sağ çıkıp iyileşenler. */
  survivors: number;
  /** Geri dönenler. */
  revived: number;
  /** Baskına giden toplam can / toplam azami can (0-1); birim yoksa 0. */
  hpRatio: number;
}

export function transitionRows(result: TransitionResult): TransitionRow[] {
  return result.slots.map((s) => {
    let hp = 0;
    let maxHp = 0;
    for (const u of s.units) {
      hp += u.hp;
      maxHp += u.maxHp;
    }
    return {
      slot: s.slot,
      championId: s.championId,
      survivors: s.units.length - s.revived,
      revived: s.revived,
      hpRatio: maxHp > 0 ? hp / maxHp : 0,
    };
  });
}
