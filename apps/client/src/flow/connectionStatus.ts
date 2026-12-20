/** Oyunun üstünde gösterilen bağlantı durumu (StatusScene okur, OnlineMatch yazar). */
export interface ConnectionStatus {
  /** Kendi bağlantımız koptu, SDK yeniden bağlanıyor. */
  reconnecting: boolean;
  /** Rakibin bağlantısı koptu (players[].connected), sunucu koltuğunu tutuyor. */
  opponentAway: boolean;
}

export const STATUS_TEXT = {
  reconnecting: 'Bağlantı koptu, yeniden bağlanılıyor...',
  opponentAway: 'Rakibin bağlantısı koptu, bekleniyor',
} as const;

/** Gösterilecek bant metni; kendi kopmamız önce gelir (o sırada rakibin durumu bilinmez). */
export function statusText(status: ConnectionStatus): string | null {
  if (status.reconnecting) return STATUS_TEXT.reconnecting;
  if (status.opponentAway) return STATUS_TEXT.opponentAway;
  return null;
}

let current: ConnectionStatus = { reconnecting: false, opponentAway: false };

export function getConnectionStatus(): ConnectionStatus {
  return current;
}

export function setConnectionStatus(patch: Partial<ConnectionStatus>): void {
  current = { ...current, ...patch };
}
