import { describe, expect, it } from 'vitest';
import { sceneForPhase } from './onlinePhase';
import { SceneKey } from './session';

describe('sceneForPhase', () => {
  it('tanıtım, yerleşim ve savaş kendi sahnesine geçirir', () => {
    expect(sceneForPhase('intro', SceneKey.Lobby)).toBe(SceneKey.Intro);
    expect(sceneForPhase('placement', SceneKey.Intro)).toBe(SceneKey.Placement);
    expect(sceneForPhase('battle', SceneKey.Placement)).toBe(SceneKey.Battle);
  });

  it('beklemede ve zaten doğru sahnedeyken değişmez', () => {
    expect(sceneForPhase('waiting', SceneKey.Lobby)).toBeNull();
    expect(sceneForPhase('intro', SceneKey.Intro)).toBeNull();
  });

  it("geçiş, baskın ve sonuç sahne değiştirmez (Sonuç'a battleResult geçirir)", () => {
    for (const phase of ['transition', 'raid', 'result'] as const) {
      expect(sceneForPhase(phase, SceneKey.Battle)).toBeNull();
    }
  });

  it('Sonuç, hata ve Menü ekranından çıkarılmaz', () => {
    expect(sceneForPhase('battle', SceneKey.Result)).toBeNull();
    expect(sceneForPhase('intro', SceneKey.Error)).toBeNull();
    expect(sceneForPhase('placement', SceneKey.Menu)).toBeNull();
  });
});
