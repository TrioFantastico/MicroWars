import { balance, createDefaultVillage, type Command, type RaidInput } from '@microwars/shared';
import { createRaidEngine, runRaid } from '@microwars/sim';
import { describe, expect, it } from 'vitest';
import { readRaidCommands, simulateRaid } from './raid.js';

const drop = { type: 'raidDrop', tick: 1, slot: 0, x: 1, y: 10 } as const;
const order = { type: 'raidOrder', tick: 2, slot: 0 } as const;

describe('readRaidCommands', () => {
  it('geçerli komutları yalnızca bilinen alanlarıyla döner', () => {
    const commands: Command[] = [
      drop,
      { ...order, target: { kind: 'position', x: 5, y: 6 } },
      { ...order, target: { kind: 'structure', structureId: 'belediye' } },
      { type: 'raidRetreat', tick: 9 },
    ];
    expect(readRaidCommands(commands.map((c) => ({ ...c, extra: 1 })))).toEqual(commands);
    expect(readRaidCommands([])).toEqual([]);
  });

  it.each<[string, unknown]>([
    ['liste değil', { 0: drop }],
    ['boş öğe', [null]],
    ['tick 0', [{ ...drop, tick: 0 }]],
    ['kesirli tick', [{ ...drop, tick: 1.5 }]],
    ['slot yok', [{ ...drop, slot: undefined }]],
    ['konum NaN', [{ ...drop, x: NaN }]],
    ['konum metin', [{ ...drop, y: '3' }]],
    ['hedefsiz emir', [order]],
    ['bilinmeyen hedef', [{ ...order, target: { kind: 'unit', id: 3 } }]],
    ['meydan yeteneği', [{ type: 'ability', tick: 1, team: 0, abilityId: 'meteor', x: 1, y: 1 }]],
    ['biri bile bozuksa', [drop, { ...drop, tick: '2' }]],
  ])('reddeder: %s', (_label, value) => {
    expect(readRaidCommands(value)).toBeNull();
  });
});

describe('simulateRaid', () => {
  const unit = { hp: 180, maxHp: 180 };
  const input: RaidInput = {
    seed: 1,
    attacker: {
      team: 1,
      slots: [0, 1].map((slot) => ({
        slot,
        championId: 'barbar',
        level: 1,
        units: Array(10).fill(unit),
        revived: 0,
      })),
    },
    village: createDefaultVillage(balance),
  };

  it("sim'in kendi koşucusuyla aynı sonucu verir; komut sırası tick'ten okunur", () => {
    const commands: Command[] = [{ ...drop, slot: 1, tick: 40 }, drop];
    const result = simulateRaid(createRaidEngine(balance), input, commands);
    expect(result).toEqual(runRaid(balance, input, commands).result);
    expect(Object.values(result.structureDamage).some((damage) => damage > 0)).toBe(true);
  });

  it('kimse bırakılmazsa süre dolunca biter', () => {
    expect(simulateRaid(createRaidEngine(balance), input, [])).toMatchObject({
      reason: 'timeout',
      loot: { gold: 0, wood: 0 },
    });
  });
});
