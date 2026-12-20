import type { FrameUnit, Vec2 } from '@microwars/shared';

/** İkinci nida için düşmana yaklaşma payı (dünya birimi, menzile eklenir) ve en kısa ara. */
export const CHARGE = { approachMargin: 3, minGapMs: 1500 } as const;

export interface ChargeShout {
  team: number;
  slot: number;
  championId: string;
  /** Nidanın sol-sağ dağılımı için temsilci birim. */
  unitId: number;
}

/**
 * Hücum nidası izleyici (saf): GRUP (takım + slot) başına en fazla iki nida. İlki grup
 * yürümeye başlayınca, ikincisi grubun bir birimi en yakın düşmana menzil + pay kadar
 * yaklaşınca (ilkinden en az minGapMs sonra). Sürekli tekrar etmez.
 */
export class ChargeTracker {
  private readonly shouts = new Map<string, { count: number; at: number }>();

  update(
    units: readonly FrameUnit[],
    nowMs: number,
    enemiesOf: (team: number) => readonly Vec2[],
    rangeOf: (championId: string) => number,
    canShout: (championId: string) => boolean,
  ): ChargeShout[] {
    const out: ChargeShout[] = [];
    const groups = new Map<string, FrameUnit[]>();
    for (const u of units) {
      if (u.state === 'dead' || !canShout(u.championId)) continue;
      const key = `${u.team}:${u.slot}`;
      const list = groups.get(key);
      if (list) list.push(u);
      else groups.set(key, [u]);
    }
    for (const [key, group] of groups) {
      const done = this.shouts.get(key);
      const lead = group[0]!;
      if (!done) {
        const mover = group.find((u) => u.state === 'moving');
        if (!mover) continue;
        this.shouts.set(key, { count: 1, at: nowMs });
        out.push(shout(mover));
        continue;
      }
      if (done.count >= 2 || nowMs - done.at < CHARGE.minGapMs) continue;
      const reach = rangeOf(lead.championId) + CHARGE.approachMargin;
      const enemies = enemiesOf(lead.team);
      const near = group.find((u) =>
        enemies.some((e) => Math.hypot(e.x - u.x, e.y - u.y) <= reach),
      );
      if (!near) continue;
      this.shouts.set(key, { count: 2, at: nowMs });
      out.push(shout(near));
    }
    return out;
  }
}

const shout = (u: FrameUnit): ChargeShout => ({
  team: u.team,
  slot: u.slot,
  championId: u.championId,
  unitId: u.id,
});

/** Nidalar arası rastgele süre (ms, başlangıçtan başlangıca). */
export const SHOUTS = { minGapMs: 9000, maxGapMs: 14000 } as const;

/**
 * Nida zamanlayıcı (saf, rastgelelik dışarıdan). Savaşın ilk hücum nidası hemen çalar; sonraki
 * her nida (hücum nidaları dahil) öncekinden 9-14 sn sonra, tek tek. Süresi gelince pick yaşayan
 * gruplardan birini seçer.
 */
export class ShoutScheduler {
  /** Sıradaki nidanın en erken anı; ilk nidadan önce null. */
  private nextAt: number | null = null;

  constructor(private readonly rand: () => number = Math.random) {}

  /** Sırası geldiyse nidayı kaydeder ve true döner. Uzun nida bitmeden yenisi başlamaz. */
  tryShout(nowMs: number, durationMs: number): boolean {
    if (this.nextAt !== null && nowMs < this.nextAt) return false;
    this.nextAt = nowMs + Math.max(durationMs, this.gap());
    return true;
  }

  /** Sırası gelmişse gruplardan rastgele biri; ilk nidayı hücum başlatır. */
  pick<T>(groups: readonly T[], nowMs: number): T | null {
    if (this.nextAt === null || nowMs < this.nextAt || groups.length === 0) return null;
    return groups[Math.min(groups.length - 1, Math.floor(this.rand() * groups.length))]!;
  }

  private gap(): number {
    return SHOUTS.minGapMs + this.rand() * (SHOUTS.maxGapMs - SHOUTS.minGapMs);
  }
}
