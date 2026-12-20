// Meydan fixture'larının sonuç ve frame hash'leri sabit: motor değişikliği mevcut davranışı bozmasın.
import { readFileSync } from 'node:fs';
import { balance, type Command, type MatchInput } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { runBattle, stableHash } from '../src/index.js';

const expected: Record<string, { result: string; frames: string }> = {
  'ayna.json': { result: '438a61f4', frames: '5239ca61' },
  'ayna-meteor.json': { result: 'f3fd1707', frames: '1230d3ff' },
  'dev-buyucu-vs-goblin-okcu-barbar.json': { result: '519897aa', frames: 'aee98ff9' },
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
