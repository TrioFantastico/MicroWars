import Phaser from 'phaser';
import type { WaitReason } from '../flow/onlinePhase';
import { getSession, SceneKey } from '../flow/session';
import { Countdown } from '../ui/Countdown';
import { addLabel, addTitle } from '../ui/text';
import { TextColors } from '../ui/theme';

const MESSAGE_Y = 300;
const TIMER = { x: 1200, y: 32 } as const;

const TEXT: Record<WaitReason, { title: string; message: string }> = {
  decision: { title: 'Geçiş', message: 'Rakip karar veriyor' },
  raidStart: { title: 'Baskın', message: 'Baskın başlıyor…' },
  raid: { title: 'Baskın', message: 'Rakip köyüne saldırıyor' },
  report: { title: 'Baskın', message: 'Rapor bekleniyor' },
};

/** Online bekleme ekranı: sahneyi sunucu (aşama, raidStart, report) değiştirir. */
export class WaitingScene extends Phaser.Scene {
  private countdown?: Countdown;

  constructor() {
    super(SceneKey.Waiting);
  }

  create(data: { reason?: WaitReason }): void {
    const { title, message } = TEXT[data.reason ?? 'report'];
    addTitle(this, title);
    addLabel(this, this.scale.width / 2, MESSAGE_Y, message, TextColors.primary);
    const endsAt = getSession().phaseEndsAt;
    this.countdown =
      endsAt && data.reason !== 'report'
        ? new Countdown(this, TIMER.x, TIMER.y, endsAt, () => undefined)
        : undefined;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.countdown?.stop());
  }
}
