import { describe, expect, it } from 'vitest';
import { addToDraft, canAdd, clearSlot, emptyDraft, isComplete } from './squad';

const rules = { slotCount: 3, maxSameChampion: 2 };

describe('kadro taslağı', () => {
  it('ilk boş slota ekler ve slot sayısıyla sınırlar', () => {
    let draft = emptyDraft(rules);
    draft = addToDraft(draft, 'okcu', rules);
    draft = addToDraft(draft, 'dev', rules);
    draft = addToDraft(draft, 'goblin', rules);
    expect(draft).toEqual(['okcu', 'dev', 'goblin']);
    expect(isComplete(draft)).toBe(true);
    expect(addToDraft(draft, 'buyucu', rules)).toBe(draft);
  });

  it('aynı şampiyon sınırını uygular', () => {
    let draft = emptyDraft(rules);
    draft = addToDraft(draft, 'barbar', rules);
    draft = addToDraft(draft, 'barbar', rules);
    expect(canAdd(draft, 'barbar', rules)).toBe(false);
    expect(addToDraft(draft, 'barbar', rules)).toEqual(['barbar', 'barbar', null]);
  });

  it('slot temizlenince boşluğa yeniden eklenir', () => {
    let draft = addToDraft(addToDraft(emptyDraft(rules), 'okcu', rules), 'dev', rules);
    draft = clearSlot(draft, 0);
    expect(isComplete(draft)).toBe(false);
    expect(addToDraft(draft, 'goblin', rules)).toEqual(['goblin', 'dev', null]);
    expect(clearSlot(draft, 9)).toBe(draft);
  });
});
