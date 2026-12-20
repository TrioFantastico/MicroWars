import Phaser from 'phaser';
import { getConnectionStatus, statusText } from '../flow/connectionStatus';
import { takeRaidNotice, type RaidNotice } from '../flow/raidNotice';
import { resetSession, SceneKey, updateSession } from '../flow/session';
import { currentMatch } from '../net/OnlineMatch';
import { sound } from '../audio/SoundManager';
import { SoundToggle } from '../ui/SoundToggle';
import { Colors, FONT_FAMILY, FontSize, TextColors } from '../ui/theme';

/** Bant üst UI şeridinin (64 px) hemen altında. */
const BANNER = { y: 100, height: 44, padX: 32, alpha: 0.85 } as const;
/** Baskın bildirimi bandın altında; dokununca rapor, süre dolunca kapanır. */
const NOTICE = { y: 160, height: 56, padX: 40, alpha: 0.95, closeMs: 8000 } as const;
/**
 * Ses butonu sağ üst köşede, sayacın (x 1200) sağında. Köy ekranında sağ üstte kaynak yazısı
 * olduğu için üst şeridin altına iner.
 */
const SOUND_TOGGLE = { rightMargin: 28, y: 32, belowBarY: 92 } as const;
const BELOW_BAR_SCENES: ReadonlySet<string> = new Set([SceneKey.Village]);

/**
 * Her sahnenin üstünde duran bağlantı bandı (Boot'ta bir kez başlatılır, hiç kapanmaz).
 * Sahne listesinde en sonda olduğu için en üstte çizilir. Arkaya alınmış maçın raporu gelince
 * altında dokunulabilir bildirim çıkar (tek etkileşimli nesne).
 */
export class StatusScene extends Phaser.Scene {
  private bg!: Phaser.GameObjects.Rectangle;
  private label!: Phaser.GameObjects.Text;
  private shown: string | null = null;
  private notice?: Phaser.GameObjects.Container;
  private noticeTimer?: Phaser.Time.TimerEvent;
  private soundToggle!: SoundToggle;
  private sceneUnder: string | null = null;

  constructor() {
    super(SceneKey.Status);
  }

  create(): void {
    const { width } = this.scale;
    this.shown = null;
    this.bg = this.add
      .rectangle(width / 2, BANNER.y, width, BANNER.height, Colors.panel, BANNER.alpha)
      .setVisible(false);
    this.label = this.add
      .text(width / 2, BANNER.y, '', {
        fontFamily: FONT_FAMILY,
        fontSize: FontSize.body,
        color: TextColors.primary,
      })
      .setOrigin(0.5)
      .setVisible(false);
    this.sceneUnder = null;
    this.soundToggle = new SoundToggle(this, width - SOUND_TOGGLE.rightMargin, SOUND_TOGGLE.y);
  }

  override update(): void {
    const notice = takeRaidNotice();
    if (notice) this.showNotice(notice);
    this.placeSoundToggle();
    const text = statusText(getConnectionStatus());
    if (text === this.shown) return;
    this.shown = text;
    this.bg.setVisible(text !== null);
    this.label.setVisible(text !== null).setText(text ?? '');
    if (text) this.bg.setSize(this.label.width + BANNER.padX * 2, BANNER.height);
  }

  /** Alttaki sahne değişince ses butonunun yüksekliği. */
  private placeSoundToggle(): void {
    const under = this.game.scene.getScenes(true).find((s) => s.scene.key !== SceneKey.Status);
    const key = under?.scene.key ?? null;
    if (key === this.sceneUnder) return;
    this.sceneUnder = key;
    const below = key !== null && BELOW_BAR_SCENES.has(key);
    this.soundToggle.setY(below ? SOUND_TOGGLE.belowBarY : SOUND_TOGGLE.y);
  }

  private showNotice(notice: RaidNotice): void {
    this.hideNotice();
    sound.play('raidAlert');
    const { width } = this.scale;
    const label = this.add
      .text(0, 0, notice.text, {
        fontFamily: FONT_FAMILY,
        fontSize: FontSize.body,
        color: TextColors.primary,
      })
      .setOrigin(0.5);
    const bg = this.add
      .rectangle(0, 0, label.width + NOTICE.padX * 2, NOTICE.height, Colors.panel, NOTICE.alpha)
      .setStrokeStyle(2, Colors.accent)
      .setInteractive({ useHandCursor: true })
      .on('pointerup', () => this.openReport(notice));
    this.notice = this.add.container(width / 2, NOTICE.y, [bg, label]);
    this.noticeTimer = this.time.delayedCall(NOTICE.closeMs, () => this.hideNotice());
  }

  private hideNotice(): void {
    this.noticeTimer?.remove();
    this.noticeTimer = undefined;
    this.notice?.destroy();
    this.notice = undefined;
  }

  /** Rapor ekranı o maçın oturum bilgisiyle açılır (oturum o an başka işe ait olabilir). */
  private openReport({ report, team, intent, arenaId }: RaidNotice): void {
    this.hideNotice();
    if (currentMatch()) return;
    resetSession(intent);
    updateSession({ team, arenaId, report });
    const current = this.game.scene.getScenes(true).find((s) => s.scene.key !== SceneKey.Status);
    if (current) current.scene.start(SceneKey.Result);
    else this.game.scene.start(SceneKey.Result);
  }
}
