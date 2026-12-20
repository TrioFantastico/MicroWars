import type { MatchPhase } from '@microwars/shared';
import { SceneKey } from './session';

/**
 * Online'da sunucu aşamasının sürdüğü sahneler. Bekleme ekranı Lobby'dir (aşama değişmeden
 * kalınır). Savaştan sonra Sonuç'a sunucu aşaması değil battleResult geçirir; geçiş ve baskın
 * henüz yok, sunucu o aşamalara geçse de sahne değişmez.
 */
const ONLINE_PHASE_SCENE: Record<MatchPhase, SceneKey | null> = {
  waiting: null,
  intro: SceneKey.Intro,
  placement: SceneKey.Placement,
  battle: SceneKey.Battle,
  transition: null,
  raid: null,
  result: null,
};

/** Sahneden çıkılmayan ekranlar: Sonuç ve hata ekranı (oradan yalnızca Menü'ye dönülür). */
const TERMINAL: ReadonlySet<string> = new Set([SceneKey.Result, SceneKey.Error, SceneKey.Menu]);

/** Aşama değişince başlatılacak sahne; değişiklik gerekmiyorsa null. */
export function sceneForPhase(phase: MatchPhase, current: string | undefined): SceneKey | null {
  if (current !== undefined && TERMINAL.has(current)) return null;
  const target = ONLINE_PHASE_SCENE[phase];
  return target && target !== current ? target : null;
}

/**
 * Sayfa yenilenip maça dönülünce ilk durumun sahnesi. Bekleme → Lobby; geçiş/baskın/sonuç
 * aşamalarında sahne değişmez, kaçırılan battleResult Sonuç'u açar.
 */
export function resumeSceneForPhase(phase: MatchPhase): SceneKey | null {
  return phase === 'waiting' ? SceneKey.Lobby : ONLINE_PHASE_SCENE[phase];
}

/** battleResult ne yapılır: ilkini Savaş sahnesi bitirir, başka sahnedeyse Sonuç açılır; tekrarı yok sayılır. */
export type BattleResultAction = 'ignore' | 'toBattle' | 'openResult';

export function battleResultAction(
  alreadySeen: boolean,
  current: string | undefined,
): BattleResultAction {
  if (alreadySeen || current === SceneKey.Result) return 'ignore';
  return current === SceneKey.Battle ? 'toBattle' : 'openResult';
}
