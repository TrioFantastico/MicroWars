/** Kök .env VITE_SERVER_URL (ws/wss, ör. tünel); yoksa yerel geliştirme sunucusu. */
export const SERVER_URL: string = import.meta.env.VITE_SERVER_URL ?? 'ws://localhost:2567';

/** Sunucunun iki adresi: HTTP uçları (/auth/guest) ve Colyseus oda bağlantısı. */
export interface ServerEndpoints {
  http: string;
  ws: string;
}

/**
 * VITE_SERVER_URL'i (ws://, wss://, http:// veya https://) iki biçime çevirir; sondaki /
 * temizlenir. Güvenli adres (wss/https) iki biçimde de güvenli kalır (ör. tünel).
 */
export function serverEndpoints(raw: string): ServerEndpoints {
  const trimmed = raw.trim().replace(/\/+$/, '');
  const match = /^(wss?|https?):\/\/(.+)$/i.exec(trimmed);
  if (!match) throw new Error(`geçersiz sunucu adresi: ${raw}`);
  const secure = /^(wss|https)$/i.test(match[1]!);
  const rest = match[2]!;
  return {
    http: `${secure ? 'https' : 'http'}://${rest}`,
    ws: `${secure ? 'wss' : 'ws'}://${rest}`,
  };
}
