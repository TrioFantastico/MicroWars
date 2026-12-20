import { describe, expect, it } from 'vitest';
import { balance, type Command } from '@microwars/shared';
import {
  buildRaidSubmit,
  canRetrySubmit,
  MAX_MESSAGE_BYTES,
  messageBytes,
  RAID_SUBMIT_GRACE_MS,
} from './raidSubmit';

describe('raidSubmit', () => {
  it('en kalabalık kayıt (tüm slotlar, tüm sancaklar, geri çekilme) 4 KB altında', () => {
    const commands: Command[] = [];
    for (let slot = 0; slot < balance.squad.slotCount; slot++) {
      commands.push({ type: 'raidDrop', tick: 1199, slot, x: 1.2345678901234, y: 22.123456789012 });
    }
    for (let i = 0; i < balance.raid.bannerOrders; i++) {
      commands.push({
        type: 'raidOrder',
        tick: 1199,
        slot: i,
        target: { kind: 'structure', structureId: 'x'.repeat(64) },
      });
    }
    commands.push({ type: 'raidRetreat', tick: 1200 });
    const payload = buildRaidSubmit(commands);
    expect(payload.commands).toEqual(commands);
    expect(messageBytes(payload)).toBeLessThanOrEqual(MAX_MESSAGE_BYTES);
  });

  it('sınır aşılırsa önce sondaki emirler çıkar', () => {
    const drop: Command = { type: 'raidDrop', tick: 1, slot: 0, x: 1, y: 1 };
    const order = (slot: number): Command => ({
      type: 'raidOrder',
      tick: 2,
      slot,
      target: { kind: 'position', x: 1, y: 1 },
    });
    const all = [drop, order(0), order(1)];
    const limit = messageBytes({ commands: [drop, order(0)] });
    expect(buildRaidSubmit(all, limit).commands).toEqual([drop, order(0)]);
  });

  it('yeniden deneme: hak ve sunucu payı varken', () => {
    expect(canRetrySubmit(0, 1000, 1)).toBe(true);
    expect(canRetrySubmit(0, 1000, 0)).toBe(false);
    expect(canRetrySubmit(1000 + RAID_SUBMIT_GRACE_MS, 1000, 1)).toBe(false);
  });
});
