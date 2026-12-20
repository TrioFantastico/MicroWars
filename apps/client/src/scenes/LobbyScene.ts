import Phaser from 'phaser';
import { getSession, SceneKey } from '../flow/session';
import { connectMatch, currentMatch, leaveMatch, NetError } from '../net/OnlineMatch';
import { NET_ERROR_TEXT } from '../net/errors';
import { Button } from '../ui/Button';
import { addLabel, addTitle } from '../ui/text';
import { FONT_FAMILY, TextColors } from '../ui/theme';

const STATUS_Y = 200;
const CODE_Y = 330;
const CODE_FONT_SIZE = '96px';
const NOTE_Y = 440;
const BUTTON_Y = 600;
const BUTTON_DX = 160;
const BUTTON_WIDTH = 260;

/**
 * Bağlanma ve bekleme. Oda açan büyük oda kodunu görür (Kopyala, Vazgeç); katılan yalnızca
 * "katılıyor", hızlı maç arayan "Rakip aranıyor…" görür. Rakip gelince sahneyi sunucunun aşaması
 * değiştirir (OnlineMatch).
 */
export class LobbyScene extends Phaser.Scene {
  private status!: Phaser.GameObjects.Text;
  private cancelButton!: Button;
  /** Kullanıcı Vazgeç'e bastı. */
  private cancelled = false;
  /** Sahne kapandı (Vazgeç, hata veya sunucu aşaması başka sahneye geçirdi). */
  private closed = false;

  constructor() {
    super(SceneKey.Lobby);
  }

  /** resumed: sayfa yenilenip bekleyen odaya dönüldü; yeniden bağlanılmaz, kod gösterilir. */
  create(data?: { resumed?: boolean }): void {
    this.cancelled = false;
    this.closed = false;
    const { width } = this.scale;
    const { kind } = getSession().intent;
    addTitle(this, kind === 'quick' ? 'Hızlı Maç' : kind === 'join' ? 'Odaya Katıl' : 'Oda Aç');
    this.status = addLabel(this, width / 2, STATUS_Y, 'Sunucuya bağlanılıyor…', TextColors.primary);
    this.cancelButton = new Button(this, width / 2, BUTTON_Y, 'Vazgeç', () => this.cancel(), {
      width: BUTTON_WIDTH,
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.closed = true;
    });
    const resumed = data?.resumed ? currentMatch() : null;
    if (resumed) this.showWaiting(resumed.code);
    else void this.connect();
  }

  private async connect(): Promise<void> {
    try {
      const match = await connectMatch(this.game);
      if (match === null) return;
      // Bağlanırken Vazgeç'e basıldı: oda açıldıysa çık.
      if (this.cancelled) {
        match.leave();
        return;
      }
      // Katılırken ilk durum sahneyi zaten Tanıtım'a geçirmiş olabilir.
      if (this.closed) return;
      this.showWaiting(match.code);
    } catch (error) {
      if (this.cancelled || this.closed) return;
      const message = error instanceof NetError ? error.message : NET_ERROR_TEXT.unreachable;
      this.scene.start(SceneKey.Error, { message });
    }
  }

  private showWaiting(code: string): void {
    const { kind } = getSession().intent;
    if (kind === 'quick') this.status.setText('Rakip aranıyor…');
    else if (kind === 'join') this.status.setText('Odaya katılınıyor…');
    else this.showCode(code);
  }

  private showCode(code: string): void {
    const { width } = this.scale;
    this.status.setText('Oda kodunu rakibine ver. Rakip bekleniyor…');
    this.add
      .text(width / 2, CODE_Y, code, {
        fontFamily: FONT_FAMILY,
        fontSize: CODE_FONT_SIZE,
        color: TextColors.primary,
      })
      .setOrigin(0.5);
    const note = addLabel(this, width / 2, NOTE_Y, '');
    this.cancelButton.setPosition(width / 2 + BUTTON_DX, BUTTON_Y);
    new Button(
      this,
      width / 2 - BUTTON_DX,
      BUTTON_Y,
      'Kopyala',
      () => {
        // Pano API'si yalnızca güvenli bağlamda (https, localhost) var.
        const failed = () => note.setText('Kopyalanamadı; kodu elle paylaş.');
        if (!navigator.clipboard) failed();
        else
          navigator.clipboard
            .writeText(code)
            .then(() => note.setText('Kod kopyalandı.'))
            .catch(failed);
      },
      { width: BUTTON_WIDTH },
    );
  }

  private cancel(): void {
    this.cancelled = true;
    leaveMatch();
    this.scene.start(SceneKey.Menu);
  }
}
