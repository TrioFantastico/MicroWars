import { describe, expect, it } from 'vitest';
import { createInitialState } from './MatchState.js';

describe('MatchState', () => {
  it('bekleme aşamasında başlar', () => {
    const state = createInitialState();
    expect(state.phase).toBe('waiting');
    expect(state.winner).toBe(-1);
  });
});
