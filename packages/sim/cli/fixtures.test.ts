// Meydan fixture'larının sonuç ve frame hash'leri sabit: motor değişikliği mevcut davranışı bozmasın.
import { readFileSync } from 'node:fs';
import { balance, type Command, type MatchInput } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { runBattle, stableHash } from '../src/index.js';

const expected: Record<string, { result: string; frames: string }> = {
  'ayna.json': { result: '2c5d2325', frames: '27588beb' },
  'ayna-meteor.json': { result: 'c20463c8', frames: 'efbc1698' },
  'dev-buyucu-vs-goblin-okcu-barbar.json': { result: '855a1208', frames: 'cac62669' },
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
