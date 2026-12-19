// Görsel sabitler (oyun değeri değil): renkler, yazı tipleri, boyutlar.
export const Colors = {
  background: 0x1b1f2a,
  panel: 0x2a3142,
  panelHover: 0x3a445c,
  panelDisabled: 0x23283a,
  accent: 0xf4e3b2,
  team0: 0x4a90d9,
  team1: 0xd9534a,
} as const;

export const TextColors = {
  primary: '#f4e3b2',
  muted: '#8a93a8',
  disabled: '#555d70',
} as const;

export const FONT_FAMILY = 'sans-serif';

export const FontSize = {
  title: '56px',
  heading: '36px',
  body: '24px',
  small: '18px',
} as const;

/** Dokunmatik için en küçük rahat dokunma alanı (px). */
export const MIN_TOUCH = 64;
