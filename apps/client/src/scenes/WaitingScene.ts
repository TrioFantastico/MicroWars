import Phaser from 'phaser';
import { sound } from '../audio/SoundManager';
import { balance } from '@microwars/shared';
import type { WaitReason } from '../flow/onlinePhase';
import { getSession, SceneKey } from '../flow/session';
import { LAYER_SPAN } from '../iso/depth';
import { currentMatch } from '../net/OnlineMatch';
import { getDeviceId } from '../net/device';
import { SERVER_URL, serverEndpoints } from '../net/serverUrl';
import { Button } from '../ui/Button';
import { Countdown } from '../ui/Countdown';
import { addLabel, addTitle } from '../ui/text';
import { Colors, TextColors } from '../ui/theme';
import { VillageView } from '../village/VillageView';
import { fetchVillageScreen } from '../villageScreen/api';

const MESSAGE_Y = 300;
const TIMER = { x: 1200, y: 32 } as const;
const SKIP_BUTTON = { y: 420, width: 200 } as const;
const HINT_Y = 480;
/** Köy arkada soluk durur; yazılar köyün (yapı derinlikleri) üstünde. */
const DIM = { depth: 3 * LAYER_SPAN, alpha: 0.55 } as const;
const UI_DEPTH = 4 * LAYER_SPAN;

const TEXT: Record<WaitReason, { title: string; message: string }> = {
  decision: { title: 'Geçiş', message: 'Rakip karar veriyor' },
  raidStart: { title: 'Baskın', message: 'Baskın başlıyor…' },
  raid: { title: 'Baskın', message: 'Rakip köyüne saldırıyor' },
  report: { title: 'Baskın', message: 'Rapor bekleniyor' },
};

/** Savunanın beklediği nedenler: Geç ile Menü'ye dönülebilir, rapor bildirimle gelir. */
const SKIPPABLE: ReadonlySet<WaitReason> = new Set(['decision', 'raid']);

/**
 * Online bekleme ekranı: sahneyi sunucu (aşama, raidStart, report) değiştirir. Arkada oyuncunun
 * kendi köyü (sunucudan; gelmezse sade arka plan).
 */
export class WaitingScene extends Phaser.Scene {
  private countdown?: Countdown;
  private alive = false;

  constructor() {
    super(SceneKey.Waiting);
  }

  create(data: { reason?: WaitReason }): void {
    this.alive = true;
    const reason = data.reason ?? 'report';
    const { width, height } = this.scale;
    const { title, message } = TEXT[reason];
    this.add
      .rectangle(0, 0, width, height, Colors.background, DIM.alpha)
      .setOrigin(0)
      .setDepth(DIM.depth);
    addTitle(this, title).setDepth(UI_DEPTH);
    if (reason === 'raid') sound.play('raidAlert');
    addLabel(this, width / 2, MESSAGE_Y, message, TextColors.primary).setDepth(UI_DEPTH);
    const endsAt = getSession().phaseEndsAt;
    this.countdown =
      endsAt && reason !== 'report'
        ? new Countdown(this, TIMER.x, TIMER.y, endsAt, () => undefined)
        : undefined;
    this.countdown?.gameObject.setDepth(UI_DEPTH);
    if (SKIPPABLE.has(reason) && currentMatch()) {
      new Button(this, width / 2, SKIP_BUTTON.y, 'Geç', () => this.skip(), {
        width: SKIP_BUTTON.width,
      }).setDepth(UI_DEPTH);
      addLabel(this, width / 2, HINT_Y, 'Sonuç gelince bildirim çıkar').setDepth(UI_DEPTH);
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.alive = false;
      this.countdown?.stop();
    });
    void this.showOwnVillage();
  }

  /** Oda arkada açık kalır (yeniden bağlanma anahtarı korunur); Menü odadan çıkmaz. */
  private skip(): void {
    currentMatch()?.sendToBackground();
    this.scene.start(SceneKey.Menu);
  }

  /** Oyuncunun kendi köyü; gelmezse sade arka plan (uydurma köy gösterilmez). */
  private async showOwnVillage(): Promise<void> {
    try {
      const { village } = await fetchVillageScreen(serverEndpoints(SERVER_URL).http, getDeviceId());
      if (this.alive) new VillageView(this, village, balance.village.entryLane);
    } catch (error) {
      console.warn('bekleme ekranı: köy yüklenemedi', error);
    }
  }
}
