import {
  applyLevel,
  balance,
  upgradeCost,
  type ResourceKind,
  type VillageStructure,
} from '@microwars/shared';
import type { ApiError, PlayerSummary } from './api';

/** Kaynak adları (görsel metin). */
const RESOURCE_LABELS: Readonly<Record<ResourceKind, string>> = { gold: 'altın', wood: 'odun' };

/** Sunucu hata kodları → Türkçe mesaj; listede yoksa sunucunun mesajı. */
const ERROR_TEXTS: Readonly<Record<string, string>> = {
  unknownDefense: 'Savunma bulunamadı',
  insufficientWood: 'Odun yetmiyor',
  maxLevel: 'Savunma zaten azami seviyede',
  unauthorized: 'Oturum açılamadı, tekrar dene',
};

export interface StatChange {
  label: string;
  from: number;
  to: number;
}

/** Sağ paneldeki yükseltme bilgisi (saf; değerler balance.json'dan). */
export interface DefenseUpgradeInfo {
  level: number;
  maxLevel: number;
  /** Bir sonraki seviye; azami seviyede null. */
  next: { stats: StatChange[]; cost: { resource: ResourceKind; amount: number } } | null;
  /** Yükseltme kapalıysa Türkçe neden. */
  blocked: string | null;
}

export function defenseUpgradeInfo(
  structure: VillageStructure,
  player: PlayerSummary,
  hasUnsavedMoves: boolean,
): DefenseUpgradeInfo {
  const level = structure.level ?? 1;
  const { maxLevel } = balance.upgrades;
  if (level >= maxLevel) return { level, maxLevel, next: null, blocked: 'Azami seviyede' };

  const base = balance.defenses[structure.type];
  if (!base) throw new Error(`bilinmeyen savunma türü: ${structure.type}`);
  const now = applyLevel(base, level, balance);
  const after = applyLevel(base, level + 1, balance);
  const stats: StatChange[] = [];
  if (now.attack && after.attack) {
    stats.push({ label: 'Hasar', from: now.attack.damage, to: after.attack.damage });
  }
  stats.push({ label: 'Can', from: now.hp, to: after.hp });

  const cost = upgradeCost('defense', level + 1, balance);
  const have = player[cost.resource];
  const blocked = hasUnsavedMoves
    ? 'Önce taşımayı kaydet'
    : have < cost.amount
      ? `Yetersiz ${RESOURCE_LABELS[cost.resource]}: ${cost.amount} gerekli, ${have} var`
      : null;
  return { level, maxLevel, next: { stats, cost }, blocked };
}

export const resourceLabel = (resource: ResourceKind): string => RESOURCE_LABELS[resource];

export const upgradeErrorText = (error: ApiError): string =>
  ERROR_TEXTS[error.code] ?? error.message;

/** Panel satırı: "Hasar: 40 → 44" (ekranda tam sayı). */
export const formatStatChange = ({ label, from, to }: StatChange): string =>
  `${label}: ${Math.round(from)} → ${Math.round(to)}`;
