import type { ClientMessagePayloads, Command } from '@microwars/shared';

/** Sunucuya giden tek mesajın üst sınırı (bayt, JSON). */
export const MAX_MESSAGE_BYTES = 4096;
/**
 * Sunucu baskın süresi dolduktan sonra raidSubmit'i bu kadar bekler (MatchRoom
 * RAID_SUBMIT_GRACE_SECONDS); sonra ganimet yanar.
 */
export const RAID_SUBMIT_GRACE_MS = 5000;
/** Baskın geride kaldıysa phaseEndsAt'ten bu kadar önce kalan adımlar çizilmeden işletilir. */
export const RAID_DEADLINE_LEAD_MS = 2000;

/** Yenileyen saldırana bundan az süre kaldıysa baskın yeniden açılmaz, hemen kapatılır. */
export const RAID_RESUME_MIN_MS = 15_000;

type RaidSubmit = ClientMessagePayloads['raidSubmit'];

export function messageBytes(payload: unknown): number {
  return new TextEncoder().encode(JSON.stringify(payload)).length;
}

/**
 * raidSubmit yükü. Kayıtta yalnızca kabul edilen komutlar olduğu için sınırın çok altındadır;
 * yine de aşarsa önce sondaki sancak emirleri çıkarılır (bırakma ve geri çekilme kalır).
 */
export function buildRaidSubmit(
  commands: readonly Command[],
  maxBytes = MAX_MESSAGE_BYTES,
): RaidSubmit {
  const list = [...commands];
  while (messageBytes({ commands: list }) > maxBytes) {
    const i = list.findLastIndex((c) => c.type === 'raidOrder');
    if (i < 0) break;
    list.splice(i, 1);
  }
  return { commands: list };
}

/** Baskını baştan oynamaya yetecek süre kaldı mı (bitiş bilinmiyorsa evet). */
export function canPlayRaid(now: number, phaseEndsAt: number | undefined): boolean {
  return phaseEndsAt === undefined || phaseEndsAt - now >= RAID_RESUME_MIN_MS;
}

/** invalidRaidCommands sonrası bir kez yeniden denenir: hak kaldıysa ve sunucu hâlâ bekliyorsa. */
export function canRetrySubmit(now: number, phaseEndsAt: number, retriesLeft: number): boolean {
  return retriesLeft > 0 && now < phaseEndsAt + RAID_SUBMIT_GRACE_MS;
}
