import { balance } from '@microwars/shared';
import { getSession, SceneKey, updateSession } from '../flow/session';
import { MS_PER_SECOND } from '../flow/time';
import { addLabel } from '../ui/text';
import { PhaseScene } from './PhaseScene';

/** Tanıtım kamerası: başlangıç yakınlığı ve süre payları (toplam introSeconds; kalan pay tam görünümde bekler). */
const TOUR_ZOOM = 1.8;
const TOUR = { holdOwn: 0.1, panToEnemy: 0.35, holdEnemy: 0.1, zoomOut: 0.3 } as const;
const TOUR_EASE = 'Sine.easeInOut';
const HINT_X = 24;
const HINT_Y = 32;

export class IntroScene extends PhaseScene {
  protected readonly heading = 'Arena Tanıtımı';
  protected readonly next = SceneKey.Placement;

  constructor() {
    super(SceneKey.Intro);
  }

  protected durationSeconds(): number {
    return balance.timings.introSeconds;
  }

  override create(): void {
    super.create();
    this.ui.add(
      addLabel(
        this,
        HINT_X,
        HINT_Y,
        'Alttaki vurgulu alan senin yarın, üstteki rakibin.',
      ).setOrigin(0, 0.5),
    );
    this.playCameraTour();
  }

  /** Kendi yarından yakın başla, rakip yarıya kay, sonda tam görünüme aç. */
  private playCameraTour(): void {
    const cam = this.cameras.main;
    const total = this.durationSeconds() * MS_PER_SECOND;
    const own = this.arenaView.zoneCenter('own');
    const enemy = this.arenaView.zoneCenter('enemy');
    const { width, height } = this.scale;

    cam.setZoom(TOUR_ZOOM);
    cam.centerOn(own.x, own.y);
    this.time.delayedCall(total * TOUR.holdOwn, () => {
      cam.pan(enemy.x, enemy.y, total * TOUR.panToEnemy, TOUR_EASE);
    });
    this.time.delayedCall(total * (TOUR.holdOwn + TOUR.panToEnemy + TOUR.holdEnemy), () => {
      cam.pan(width / 2, height / 2, total * TOUR.zoomOut, TOUR_EASE);
      cam.zoomTo(1, total * TOUR.zoomOut, TOUR_EASE);
    });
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
