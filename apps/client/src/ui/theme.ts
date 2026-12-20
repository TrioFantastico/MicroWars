// Görsel sabitler (oyun değeri değil): renkler, yazı tipleri, boyutlar.
export const Colors = {
  background: 0x1b1f2a,
  panel: 0x2a3142,
  panelHover: 0x3a445c,
  panelDisabled: 0x23283a,
  accent: 0xf4e3b2,
  ownUnit: 0x4a90d9,
  ownGround: 0x6fc24a,
  enemyUnit: 0xd9534a,
  groundA: 0x4f6b3a,
  groundB: 0x587542,
  enemyGround: 0x3e4a3a,
  neutralBand: 0x8a7f62,
  tileLine: 0x1b1f2a,
  dropValid: 0x5cd65c,
  dropInvalid: 0xe05050,
  flash: 0xffffff,
  hpBack: 0x111111,
  /** Köy: giriş şeridi, yapı yedek kutuları, yıkıntı, yapı can çubuğu. */
  entryLane: 0xd9b45a,
  structureBuilding: 0xb08a5a,
  structureDefense: 0x8a8f9c,
  rubble: 0x4a4038,
  structureHp: 0xe0c050,
} as const;

/** İki rengi t oranında karıştırır (0 = a, 1 = b). */
export function mixColor(a: number, b: number, t: number): number {
  const channel = (shift: number) => {
    const ca = (a >> shift) & 0xff;
    const cb = (b >> shift) & 0xff;
    return Math.round(ca + (cb - ca) * t) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

export const TextColors = {
  primary: '#f4e3b2',
  muted: '#8a93a8',
  disabled: '#555d70',
  warning: '#e05050',
} as const;

export const FONT_FAMILY = 'sans-serif';

export const FontSize = {
  title: '56px',
  heading: '36px',
  body: '24px',
  small: '18px',
  tiny: '14px',
} as const;

/** Dokunmatik için en küçük rahat dokunma alanı (px). */
export const MIN_TOUCH = 64;
