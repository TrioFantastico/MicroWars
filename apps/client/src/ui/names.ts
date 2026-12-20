/**
 * Ekranda görünen adlar (tek tablo): şampiyonlar ve yapılar. Kodda id kalır; ekrana
 * yalnız displayName yazılır. Tabloda olmayan id'nin baş harfi büyütülür.
 */
const DISPLAY_NAMES: Readonly<Record<string, string>> = {
  barbar: 'Barbar',
  okcu: 'Okçu',
  dev: 'Dev',
  goblin: 'Goblin',
  buyucu: 'Büyücü',
  belediye: 'Belediye',
  altin_madeni: 'Altın Madeni',
  oduncu: 'Oduncu',
  okcu_kulesi: 'Okçu Kulesi',
  havan: 'Havan',
  barikat: 'Barikat',
};

export function displayName(id: string): string {
  return DISPLAY_NAMES[id] ?? id.charAt(0).toLocaleUpperCase('tr') + id.slice(1);
}
