import Phaser from 'phaser';
import { currentArena, getSession, isOnline, type SceneKey } from '../flow/session';
import { ArenaView } from '../iso/ArenaView';
import { focusView, ownHalfBounds, type CameraView, type Viewport } from '../iso/camera';
import { Button } from '../ui/Button';
import { displayName } from '../ui/names';
import { Countdown } from '../ui/Countdown';
import { MS_PER_SECOND } from '../flow/time';
import { addLabel, addTitle } from '../ui/text';
import { Colors } from '../ui/theme';

/** UI yerleşimi: üst 64 px başlık/sayaç, alt 144 px bilgi ve butonlar (arena y 64-576). */
export const TOP_BAR_Y = 32;
/** Sayacın varsayılan yeri: sağ üst (sağ kenardan px). */
const TIMER_RIGHT = 80;
const INFO_Y = 600;
const BUTTON_Y = 672;
/** Arenanın üst ve alt şeritleri (px); yazıların okunması için yarı saydam koyu zemin. */
export const TOP_BAR_HEIGHT = 64;
export const BOTTOM_BAR_HEIGHT = 144;
const BAR_ALPHA = 0.85;

/**
 * Süreli aşama sahnelerinin ortak iskeleti: arena, başlık, geri sayım, "İleri".
 * Arena ana kamerada çizilir; UI ayrı kamerada, kamera hareketinden etkilenmez.
 * Antrenmanda süre dolunca ya da İleri'ye basılınca sonraki sahneye geçer; online'da
 * sahneyi sunucunun aşaması değiştirir (İleri yok, sayaç bitince yalnızca onTimeUp).
 */
export abstract class PhaseScene extends Phaser.Scene {
  protected countdown?: Countdown;
  protected arenaView!: ArenaView;
  /** Ekranda sabit duran UI nesneleri; yalnızca UI kamerası çizer. */
  protected ui!: Phaser.GameObjects.Container;
  protected uiCamera!: Phaser.Cameras.Scene2D.Camera;
  private leaving = false;

  /** Üst şerit başlığı; boşsa başlık yok (savaş üst şeridi can barlarına ayrılır). */
  protected abstract readonly heading: string;
  protected abstract readonly next: SceneKey;
  /** Sonraki sahneye verilecek veri (ör. bekleme nedeni). */
  protected get nextData(): object | undefined {
    return undefined;
  }
  /** Aşama süresi (sn), balance.timings'den. */
  protected abstract durationSeconds(): number;

  create(): void {
    this.leaving = false;
    const { width, height } = this.scale;
    const session = getSession();

    this.arenaView = new ArenaView(this, currentArena(), session.team, session.arenaId);

    this.ui = this.add.container(0, 0);
    // Şeritler önce eklenir: container çocukları ekleme sırasıyla çizilir, yazılar üstte kalır.
    this.ui.add([
      this.add.rectangle(0, 0, width, TOP_BAR_HEIGHT, Colors.background, BAR_ALPHA).setOrigin(0),
      this.add
        .rectangle(
          0,
          height - BOTTOM_BAR_HEIGHT,
          width,
          BOTTOM_BAR_HEIGHT,
          Colors.background,
          BAR_ALPHA,
        )
        .setOrigin(0),
    ]);
    if (this.heading) this.ui.add(addTitle(this, this.heading, TOP_BAR_Y));
    this.ui.add(this.createTimer(this.timerX(), TOP_BAR_Y));
    this.buildBottomBar();

    this.uiCamera = this.cameras.add(0, 0, width, height);
    this.cameras.main.ignore(this.ui);
    this.uiCamera.ignore(this.arenaView);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.countdown?.stop());
  }

  /**
   * Sağ üstteki sayaç. Varsayılan: duvar saatiyle geri sayım; antrenmanda bitince sonraki sahne.
   * Online'da bitiş sunucunun phaseEndsAt'i (cihaz saatine çevrilmiş).
   * Savaş kendi sayacını tick'ten kurar (savaşı sayaç değil kaynak bitirir).
   */
  protected createTimer(x: number, y: number): Phaser.GameObjects.GameObject {
    const session = getSession();
    const online = isOnline(session);
    const endsAt =
      online && session.phaseEndsAt !== undefined
        ? session.phaseEndsAt
        : Date.now() + this.durationSeconds() * MS_PER_SECOND;
    this.countdown = new Countdown(this, x, y, endsAt, () =>
      online ? this.onTimeUp() : this.leave(),
    );
    return this.countdown.gameObject;
  }

  /** Sayacın x'i (varsayılan sağ üst). */
  protected timerX(): number {
    return this.scale.width - TIMER_RIGHT;
  }

  /** Alt şerit içeriği: kadro bilgisi, antrenmanda "İleri". Yerleşim kendi çubuğunu kurar. */
  protected buildBottomBar(): void {
    const { width } = this.scale;
    const session = getSession();
    this.ui.add(
      addLabel(this, width / 2, INFO_Y, `Kadro: ${session.squad.map(displayName).join(', ')}`),
    );
    if (!isOnline(session)) {
      this.ui.add(new Button(this, width / 2, BUTTON_Y, 'İleri', () => this.leave()));
    }
  }

  protected get viewport(): Viewport {
    const { width, height } = this.scale;
    return { width, height, topBar: TOP_BAR_HEIGHT, bottomBar: BOTTOM_BAR_HEIGHT };
  }

  /** Yerleşim görünümü: kendi yarıya yakın (şeritlerle çakışmadan). */
  protected placementView(): CameraView {
    const { arena, team, iso } = this.arenaView;
    return focusView(ownHalfBounds(arena, team, iso), this.viewport);
  }

  /** Ana kamerayı görünüme kurar (UI kamerası etkilenmez). */
  protected applyView(view: CameraView): void {
    this.cameras.main.setZoom(view.zoom).centerOn(view.centerX, view.centerY);
  }

  /** Online'da sayaç bitti; sahneyi sunucu değiştirir. */
  protected onTimeUp(): void {}

  protected leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.countdown?.stop();
    this.beforeLeave();
    this.scene.start(this.next, this.nextData);
  }

  /** Sahne değişmeden önce oturuma yazılacaklar için. */
  protected beforeLeave(): void {}
}
