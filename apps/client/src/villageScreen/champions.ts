import { balance, type ChampionId } from '@microwars/shared';
import type { ApiError, PlayerSummary } from './api';

/** Sunucu hata kodları → Türkçe mesaj; listede yoksa sunucunun mesajı. */
const ERROR_TEXTS: Readonly<Record<string, string>> = {
  unknownChampion: 'Şampiyon bulunamadı',
  insufficientGold: 'Altın yetmiyor',
  alreadyUnlocked: 'Şampiyon zaten açık',
  unauthorized: 'Oturum açılamadı, tekrar dene',
};

/** Şampiyonlar sekmesindeki bir satır (saf; bedel balance.json'dan). */
export interface ChampionUnlockRow {
  id: ChampionId;
  cost: number;
  unlocked: boolean;
  /** Kilitliyken açma kapalıysa Türkçe neden. */
  blocked: string | null;
}

/** balance'taki her şampiyon, balance sırasıyla. */
export function championUnlockRows(player: PlayerSummary): ChampionUnlockRow[] {
  return Object.entries(balance.champions).map(([id, champion]) => {
    const cost = champion.unlockCost;
    const unlocked = player.unlockedChampions.includes(id);
    const blocked =
      !unlocked && player.gold < cost
        ? `Altın yetmiyor: ${cost} gerekli, ${player.gold} var`
        : null;
    return { id, cost, unlocked, blocked };
  });
}

export const unlockErrorText = (error: ApiError): string =>
  ERROR_TEXTS[error.code] ?? error.message;
