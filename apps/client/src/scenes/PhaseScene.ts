import Phaser from 'phaser';
import { getSession, type SceneKey } from '../flow/session';
import { Button } from '../ui/Button';
import { Countdown } from '../ui/Countdown';
import { addLabel, addTitle } from '../ui/text';

/**
 * Süreli aşama sahnelerinin ortak iskeleti: başlık, geri sayım, "İleri".
 * Süre dolunca ya da İleri'ye basılınca sonraki sahneye geçer.
 * İçerik (arena, yerleşim, savaş) sonraki PR'larda doldurulur.
 */
export abstract class PhaseScene extends Phaser.Scene {
  protected countdown?: Countdown;
  private leaving = false;

  protected abstract readonly heading: string;
  protected abstract readonly next: SceneKey;
  /** Aşama süresi (sn), balance.timings'den. */
  protected abstract durationSeconds(): number;

  create(): void {
    this.leaving = false;
    const { width, height } = this.scale;
    const session = getSession();

    addTitle(this, this.heading);
    addLabel(this, width / 2, 130, `Kadro: ${session.squad.join(', ')}`);
    if (session.intent.kind !== 'training') {
      addLabel(this, width / 2, 160, 'Online bağlantı henüz yok (PR 6); yerel akış oynatılıyor.');
    }

    this.countdown = Countdown.fromSeconds(this, width - 80, 60, this.durationSeconds(), () =>
      this.leave(),
    );
    new Button(this, width / 2, height - 80, 'İleri', () => this.leave());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.countdown?.stop());
  }

  protected leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.countdown?.stop();
    this.beforeLeave();
    this.scene.start(this.next);
  }

  /** Sahne değişmeden önce oturuma yazılacaklar için. */
  protected beforeLeave(): void {}
}
