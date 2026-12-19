import type { ChampionId } from '@microwars/shared';
import { Colors } from '../ui/theme';

/** Sprite gelene kadar (PR 7) birimin geçici görünümü: iç renk + baş harf. */
export interface ChampionLook {
  fill: number;
  initial: string;
}

/** Şampiyonlara sırayla dağıtılan iç renkler (görsel, oyun değeri değil). */
export const CHAMPION_FILLS: readonly number[] = [
  0xe8c15a, 0x8fd16a, 0xb07ad9, 0x5ac8c8, 0xe58f4f, 0xd970a8, 0x9aa7b8, 0xc9b28a,
];

export const DEFAULT_LOOK: ChampionLook = { fill: Colors.panelHover, initial: '?' };

/**
 * championId'den genel eşleme: bilinen şampiyonun sırası renk seçer, adın ilk harfi yazılır.
 * Şampiyon adına göre özel durum yok; bilinmeyen şampiyon varsayılan görünümü alır.
 */
export function championLook(id: ChampionId, known: readonly ChampionId[]): ChampionLook {
  const index = known.indexOf(id);
  if (index < 0 || id.length === 0) return DEFAULT_LOOK;
  return {
    fill: CHAMPION_FILLS[index % CHAMPION_FILLS.length]!,
    initial: id.charAt(0).toLocaleUpperCase('tr'),
  };
}
