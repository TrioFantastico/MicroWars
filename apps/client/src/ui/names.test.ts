import { describe, expect, it } from 'vitest';
import { balance } from '@microwars/shared';
import { displayName } from './names';

describe('ekran adları', () => {
  it('şampiyon ve yapılar Türkçe', () => {
    expect(['barbar', 'okcu', 'dev', 'goblin', 'buyucu'].map(displayName)).toEqual([
      'Barbar',
      'Okçu',
      'Dev',
      'Goblin',
      'Büyücü',
    ]);
    expect(displayName('altin_madeni')).toBe('Altın Madeni');
    expect(displayName('okcu_kulesi')).toBe('Okçu Kulesi');
  });

  it("tanımsız id'nin baş harfi büyür; balance'taki her id'nin adı var", () => {
    expect(displayName('ejderha')).toBe('Ejderha');
    expect(displayName('izci')).toBe('İzci');
    const ids = [
      ...Object.keys(balance.champions),
      ...Object.keys(balance.buildings),
      ...Object.keys(balance.defenses),
    ];
    for (const id of ids) expect(displayName(id)).not.toBe(id);
  });
});
