import type { MatchPhase } from '@microwars/shared';
import { SceneKey } from './session';

/** Savaştan sonra oyuncunun rolü; savaş bitmeden null. */
export type MatchRole = 'winner' | 'loser' | null;

/** Bekleme ekranının nedeni (WaitingScene yazısı). */
export type WaitReason = 'decision' | 'raidStart' | 'raid' | 'report';

export interface SceneTarget {
  key: SceneKey;
  data?: { reason: WaitReason };
}

const waiting = (reason: WaitReason): SceneTarget => ({ key: SceneKey.Waiting, data: { reason } });

/**
 * Online'da sunucu aşamasının sürdüğü sahne. Bekleme ekranı Lobby'dir (aşama değişmeden kalınır).
 * Geçiş: kazanan Geçiş ekranı, kaybeden "Rakip karar veriyor". Baskın: saldıran raidStart'ı bekler
 * (gelince Baskın açılır), savunan "Rakip köyüne saldırıyor". Sonuç: rapor ekranı.
 */
function phaseTarget(phase: MatchPhase, role: MatchRole): SceneTarget | null {
  switch (phase) {
    case 'intro':
      return { key: SceneKey.Intro };
    case 'placement':
      return { key: SceneKey.Placement };
    case 'battle':
      return { key: SceneKey.Battle };
    case 'transition':
      return role === 'winner' ? { key: SceneKey.Transition } : waiting('decision');
    case 'raid':
      return role === 'winner' ? waiting('raidStart') : waiting('raid');
    case 'result':
      return { key: SceneKey.Result };
    case 'waiting':
    default:
      return null;
  }
}

/** Sahneden çıkılmayan ekranlar: Sonuç ve hata ekranı (oradan yalnızca Menü'ye dönülür). */
const TERMINAL: ReadonlySet<string> = new Set([SceneKey.Result, SceneKey.Error, SceneKey.Menu]);

/**
 * Aşama değişince başlatılacak sahne; değişiklik gerekmiyorsa null. Savaş sahnesi geçişe
 * kendisi geçer (bitiş görseli kesilmesin diye): orada geçiş aşaması sahne değiştirmez.
 */
export function sceneForPhase(
  phase: MatchPhase,
  current: string | undefined,
  role: MatchRole,
): SceneTarget | null {
  if (current !== undefined && TERMINAL.has(current)) return null;
  if (phase === 'transition' && current === SceneKey.Battle) return null;
  const target = phaseTarget(phase, role);
  if (!target) return null;
  return target.key === current && target.key !== SceneKey.Waiting ? null : target;
}

/**
 * Sayfa yenilenip maça dönülünce ilk durumun sahnesi. Bekleme → Lobby. Baskında yenileyen saldıran
 * baskını kaybetmiştir: raidStart gelirse Baskın açılır, gelmezse rapor beklenir.
 */
export function resumeSceneForPhase(phase: MatchPhase, role: MatchRole): SceneTarget | null {
  if (phase === 'waiting') return { key: SceneKey.Lobby };
  if (phase === 'raid' && role === 'winner') return waiting('report');
  return phaseTarget(phase, role);
}

/** Savaş sonrası bekleme: kazanan Geçiş'e, kaybeden "Rakip karar veriyor"a. */
export function afterBattleTarget(role: MatchRole): SceneTarget {
  return role === 'winner' ? { key: SceneKey.Transition } : waiting('decision');
}

/** battleResult ne yapılır: ilkini Savaş sahnesi bitirir; değilse yalnızca saklanır; tekrarı yok sayılır. */
export type BattleResultAction = 'ignore' | 'toBattle' | 'store';

export function battleResultAction(
  alreadySeen: boolean,
  current: string | undefined,
): BattleResultAction {
  if (alreadySeen) return 'ignore';
  return current === SceneKey.Battle ? 'toBattle' : 'store';
}
