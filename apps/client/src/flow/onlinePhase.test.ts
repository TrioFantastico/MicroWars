import { describe, expect, it } from 'vitest';
import {
  afterBattleTarget,
  battleResultAction,
  resumeSceneForPhase,
  sceneForPhase,
} from './onlinePhase';
import { SceneKey } from './session';

const wait = (reason: string) => ({ key: SceneKey.Waiting, data: { reason } });

describe('sceneForPhase', () => {
  it('tanıtım, yerleşim ve savaş kendi sahnesine geçirir', () => {
    expect(sceneForPhase('intro', SceneKey.Lobby, null)).toEqual({ key: SceneKey.Intro });
    expect(sceneForPhase('placement', SceneKey.Intro, null)).toEqual({ key: SceneKey.Placement });
    expect(sceneForPhase('battle', SceneKey.Placement, null)).toEqual({ key: SceneKey.Battle });
  });

  it('beklemede ve zaten doğru sahnedeyken değişmez', () => {
    expect(sceneForPhase('waiting', SceneKey.Lobby, null)).toBeNull();
    expect(sceneForPhase('intro', SceneKey.Intro, null)).toBeNull();
  });

  it('geçiş: Savaş sahnesi kendisi geçer; başka yerde kazanan Geçiş, kaybeden bekler', () => {
    expect(sceneForPhase('transition', SceneKey.Battle, 'winner')).toBeNull();
    expect(sceneForPhase('transition', SceneKey.Boot, 'winner')).toEqual({
      key: SceneKey.Transition,
    });
    expect(sceneForPhase('transition', SceneKey.Boot, 'loser')).toEqual(wait('decision'));
  });

  it('baskın: saldıran raidStart bekler, savunan izler; sonuç rapor ekranı', () => {
    expect(sceneForPhase('raid', SceneKey.Transition, 'winner')).toEqual(wait('raidStart'));
    expect(sceneForPhase('raid', SceneKey.Waiting, 'loser')).toEqual(wait('raid'));
    expect(sceneForPhase('result', SceneKey.Raid, 'winner')).toEqual({ key: SceneKey.Result });
    expect(sceneForPhase('result', SceneKey.Waiting, 'loser')).toEqual({ key: SceneKey.Result });
  });

  it('Sonuç, hata ve Menü ekranından çıkarılmaz', () => {
    expect(sceneForPhase('battle', SceneKey.Result, null)).toBeNull();
    expect(sceneForPhase('intro', SceneKey.Error, null)).toBeNull();
    expect(sceneForPhase('placement', SceneKey.Menu, null)).toBeNull();
  });
});

describe('resumeSceneForPhase', () => {
  it('beklemede Lobby, oyun aşamalarında kendi sahnesi', () => {
    expect(resumeSceneForPhase('waiting', null)).toEqual({ key: SceneKey.Lobby });
    expect(resumeSceneForPhase('intro', null)).toEqual({ key: SceneKey.Intro });
    expect(resumeSceneForPhase('battle', null)).toEqual({ key: SceneKey.Battle });
  });

  it('geçiş ve sonuç rolüne göre; baskında yenileyen saldıran rapor bekler', () => {
    expect(resumeSceneForPhase('transition', 'winner')).toEqual({ key: SceneKey.Transition });
    expect(resumeSceneForPhase('transition', 'loser')).toEqual(wait('decision'));
    expect(resumeSceneForPhase('raid', 'winner')).toEqual(wait('report'));
    expect(resumeSceneForPhase('raid', 'loser')).toEqual(wait('raid'));
    expect(resumeSceneForPhase('result', 'loser')).toEqual({ key: SceneKey.Result });
  });
});

describe('afterBattleTarget', () => {
  it('kazanan Geçiş, kaybeden karar bekler', () => {
    expect(afterBattleTarget('winner')).toEqual({ key: SceneKey.Transition });
    expect(afterBattleTarget('loser')).toEqual(wait('decision'));
  });
});

describe('battleResultAction', () => {
  it("Savaş'taysa sahneye, değilse saklanır; tekrarı yok sayılır", () => {
    expect(battleResultAction(false, SceneKey.Battle)).toBe('toBattle');
    expect(battleResultAction(false, SceneKey.Waiting)).toBe('store');
    expect(battleResultAction(false, undefined)).toBe('store');
    expect(battleResultAction(true, SceneKey.Battle)).toBe('ignore');
  });
});
