// Meydan fixture'larının sonuç ve frame hash'leri sabit: motor değişikliği mevcut davranışı bozmasın.
import { readFileSync } from 'node:fs';
import { balance, type Command, type MatchInput } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { runBattle, stableHash } from '../src/index.js';

const expected: Record<string, { result: string; frames: string }> = {
  'ayna.json': { result: 'c6a27d02', frames: '399f3d5e' },
  'ayna-meteor.json': { result: 'a3eb5616', frames: '25f542d4' },
  'dev-buyucu-vs-goblin-okcu-barbar.json': { result: '163028b7', frames: '97454d57' },
};

describe('meydan fixture hashleri', () => {
  for (const [file, hashes] of Object.entries(expected)) {
    it(file, () => {
      const fixture = JSON.parse(
        readFileSync(new URL(`../fixtures/${file}`, import.meta.url), 'utf8'),
      ) as { input: MatchInput; commands?: Command[] };
      const { result, frames } = runBattle(balance, fixture.input, fixture.commands ?? []);
      expect({ result: stableHash(result), frames: stableHash(frames) }).toEqual(hashes);
    });
  }
});
