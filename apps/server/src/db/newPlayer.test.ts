import { balance, createDefaultVillage } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { newPlayerData } from './newPlayer.js';

describe('newPlayerData', () => {
  const data = newPlayerData({ deviceId: 'd1', name: 'Test' }, balance);

  it('balance içindeki tüm şampiyonları seviye 1 verir', () => {
    expect(data.champions.create).toEqual(
      Object.keys(balance.champions).map((championId) => ({ championId, level: 1 })),
    );
  });

  it('varsayılan köyü yapı kaybetmeden binalara ve savunmalara ayırır', () => {
    const { buildings, defenses } = data.village.create;
    expect(buildings.map((b) => b.id)).toEqual(balance.village.buildings.map((b) => b.id));
    expect(defenses.map((d) => d.id)).toEqual(balance.village.defaultDefenses.map((d) => d.id));
    expect([...buildings, ...defenses]).toEqual(createDefaultVillage(balance).structures);
  });
});
