import { balance } from '@microwars/shared';
import { getSession, SceneKey, updateSession } from '../flow/session';
import { PhaseScene } from './PhaseScene';

export class IntroScene extends PhaseScene {
  protected readonly heading = 'Arena Tanıtımı';
  protected readonly next = SceneKey.Placement;

  constructor() {
    super(SceneKey.Intro);
  }

  protected durationSeconds(): number {
    return balance.timings.introSeconds;
  }
}

export class PlacementScene extends PhaseScene {
  protected readonly heading = 'Yerleşim';
  protected readonly next = SceneKey.Battle;

  constructor() {
    super(SceneKey.Placement);
  }

  protected durationSeconds(): number {
    return balance.timings.placementSeconds;
  }
}

export class BattleScene extends PhaseScene {
  protected readonly heading = 'Meydan Savaşı';
  protected readonly next = SceneKey.Result;

  constructor() {
    super(SceneKey.Battle);
  }

  protected durationSeconds(): number {
    return balance.timings.battleMaxSeconds;
  }

  protected override beforeLeave(): void {
    // Kazananı sim/sunucu belirler (PR 4-6). Şimdilik sonuç ekranı için yer tutucu.
    updateSession({ winner: getSession().team });
  }
}
