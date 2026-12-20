import { describe, expect, it } from 'vitest';
import { battleResultAction, resumeSceneForPhase, sceneForPhase } from './onlinePhase';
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

describe('resumeSceneForPhase', () => {
  it('beklemede Lobby, oyun aşamalarında kendi sahnesi', () => {
    expect(resumeSceneForPhase('waiting')).toBe(SceneKey.Lobby);
    expect(resumeSceneForPhase('intro')).toBe(SceneKey.Intro);
    expect(resumeSceneForPhase('placement')).toBe(SceneKey.Placement);
    expect(resumeSceneForPhase('battle')).toBe(SceneKey.Battle);
  });

  it('savaştan sonraki aşamalarda sahne açmaz (kaçırılan battleResult bekler)', () => {
    for (const phase of ['transition', 'raid', 'result'] as const) {
      expect(resumeSceneForPhase(phase)).toBeNull();
    }
  });
});

describe('battleResultAction', () => {
  it("Savaş'taysa sahneye, başka sahnedeyse Sonuç'a", () => {
    expect(battleResultAction(false, SceneKey.Battle)).toBe('toBattle');
    expect(battleResultAction(false, SceneKey.Boot)).toBe('openResult');
    expect(battleResultAction(false, undefined)).toBe('openResult');
  });

  it('ikinci kez gelirse veya Sonuç açıksa yok sayılır', () => {
    expect(battleResultAction(true, SceneKey.Battle)).toBe('ignore');
    expect(battleResultAction(true, SceneKey.Boot)).toBe('ignore');
    expect(battleResultAction(false, SceneKey.Result)).toBe('ignore');
  });
});
