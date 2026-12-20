import Phaser from 'phaser';
import { ROOM_CODE_LENGTH } from '@microwars/shared';
import { getSavedSquad, isOnline, resetSession, SceneKey, type MatchIntent } from '../flow/session';
import { NET_ERROR_TEXT } from '../net/errors';
import { leaveMatchUnlessBackground } from '../net/OnlineMatch';
import { addChampionThumb } from '../sprites/championSprites';
import { Button } from '../ui/Button';
import { displayName } from '../ui/names';
import { addLabel } from '../ui/text';
import { uiImage } from '../ui/uiImages';
import { Colors, FONT_FAMILY, FontSize, TextColors } from '../ui/theme';
import {
  ensureUnlockedChampions,
  getUnlockedChampions,
  wasUnlockLoadRateLimited,
  lockedInSquad,
} from '../villageScreen/unlockStore';

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const KEY_SIZE = 72;
const KEY_GAP = 12;
/** Menüdeki kadro şeridi (px). */
const SQUAD = {
  y: 230,
  slotWidth: 120,
  slotHeight: 56,
  gap: 12,
  labelDy: -48,
  thumbDx: -32,
  thumbLabelDx: 18,
} as const;
const BUTTON_Y = { change: 310, quick: 420, room: 500, training: 580, village: 660 } as const;
/** Oda Aç ve Kodla Katıl aynı satırda: merkezden uzaklık (px). */
const ROOM_BUTTON_DX = 150;
const TITLE_Y = 120;
/** Logo (assets/ui/logo): ekrandaki genişlik ve merkez (kadro yazısına değmez). */
const LOGO = { width: 360, y: 108 } as const;
/** Ses kaynağı notu: sağ alt köşe, küçük ve soluk. */
const CREDIT = { text: 'Sesler: elevenlabs.io', margin: 12, alpha: 0.55 } as const;

/** Antrenman yalnızca geliştirmede veya `?antrenman=1` ile görünür. */
function trainingVisible(): boolean {
  return import.meta.env.DEV || new URLSearchParams(location.search).get('antrenman') === '1';
}

export class MenuScene extends Phaser.Scene {
  private warning!: Phaser.GameObjects.Text;
  private code = '';
  /** Kadro kilit kontrolü sürüyor (çift basışı önler). */
  private checking = false;
  private codeText?: Phaser.GameObjects.Text;
  private joinButton?: Button;
  private keypad?: Phaser.GameObjects.Container;

  constructor() {
    super(SceneKey.Menu);
  }

  create(): void {
    // Menü'ye her dönüş açık odadan çıkar (Sonuç, hata, Vazgeç); Geç ile arkaya alınan maç kalır.
    leaveMatchUnlessBackground();
    this.keypad = undefined;
    this.code = '';
    this.checking = false;
    // Oda Aç'a basılınca beklenmesin diye açık şampiyonlar önceden yüklenir.
    const { width } = this.scale;
    const cx = width / 2;
    const warningY = (BUTTON_Y.change + BUTTON_Y.quick) / 2;
    this.warning = addLabel(this, cx, warningY, '', TextColors.warning);
    if (!getUnlockedChampions()) {
      void ensureUnlockedChampions().then(() => {
        if (this.sys.isActive()) this.updateWarning();
      });
    }

    const logo = uiImage('logo');
    if (logo) {
      const image = this.add.image(cx, LOGO.y, logo);
      image.setScale(LOGO.width / image.width);
    } else {
      this.add
        .text(cx, TITLE_Y, 'MicroWars', {
          fontFamily: FONT_FAMILY,
          fontSize: FontSize.title,
          color: TextColors.primary,
        })
        .setOrigin(0.5);
    }

    this.drawSquad(cx);
    new Button(this, cx, BUTTON_Y.change, 'Kadroyu Değiştir', () =>
      this.scene.start(SceneKey.Squad),
    );
    new Button(this, cx, BUTTON_Y.quick, 'Hızlı Maç', () =>
      this.checkSquadThen(() => this.start({ kind: 'quick' })),
    );
    new Button(this, cx - ROOM_BUTTON_DX, BUTTON_Y.room, 'Oda Aç', () =>
      this.checkSquadThen(() => this.start({ kind: 'create' })),
    );
    new Button(this, cx + ROOM_BUTTON_DX, BUTTON_Y.room, 'Kodla Katıl', () =>
      this.checkSquadThen(() => this.showKeypad()),
    );
    if (trainingVisible()) {
      new Button(this, cx, BUTTON_Y.training, 'Antrenman', () => this.start({ kind: 'training' }));
    }
    new Button(this, cx, BUTTON_Y.village, 'Köyüm', () => this.scene.start(SceneKey.Village));
    this.add
      .text(width - CREDIT.margin, this.scale.height - CREDIT.margin, CREDIT.text, {
        fontFamily: FONT_FAMILY,
        fontSize: FontSize.tiny,
        color: TextColors.muted,
      })
      .setOrigin(1, 1)
      .setAlpha(CREDIT.alpha);

    this.input.keyboard?.on('keydown', (event: KeyboardEvent) => this.onKey(event));
  }

  private updateWarning(): boolean {
    const limited = wasUnlockLoadRateLimited();
    this.warning.setText(limited ? NET_ERROR_TEXT.rateLimited : '');
    return limited;
  }

  /** Kayıtlı kadro: 5 slot, salt gösterim. */
  private drawSquad(cx: number): void {
    const squad = getSavedSquad();
    const total = squad.length * SQUAD.slotWidth + Math.max(0, squad.length - 1) * SQUAD.gap;
    addLabel(this, cx, SQUAD.y + SQUAD.labelDy, 'Kadro');
    squad.forEach((id, slot) => {
      const x = cx - total / 2 + SQUAD.slotWidth / 2 + slot * (SQUAD.slotWidth + SQUAD.gap);
      this.add
        .rectangle(x, SQUAD.y, SQUAD.slotWidth, SQUAD.slotHeight, Colors.panel)
        .setStrokeStyle(2, Colors.accent);
      // Sprite'ı olan şampiyon: solda küçük idle görseli, ad sağa kayar.
      const thumb = addChampionThumb(this, id, x + SQUAD.thumbDx, SQUAD.y, SQUAD.slotHeight);
      addLabel(
        this,
        thumb ? x + SQUAD.thumbLabelDx : x,
        SQUAD.y,
        displayName(id),
        TextColors.primary,
      );
    });
  }

  /**
   * Online'a girmeden önce: kayıtlı kadroda kilitli şampiyon varsa Kadro ekranı açılır (orada
   * uyarı görünür), kadro değiştirilmez. Sunucuya ulaşılamazsa kontrol atlanır.
   */
  private checkSquadThen(next: () => void): void {
    if (this.checking) return;
    this.checking = true;
    void ensureUnlockedChampions().then((unlocked) => {
      if (!this.sys.isActive()) return;
      this.checking = false;
      if (this.updateWarning()) return;
      if (lockedInSquad(getSavedSquad(), unlocked).length > 0) this.scene.start(SceneKey.Squad);
      else next();
    });
  }

  /** Kadro ekranı açılmaz: menüdeki kadroyla online'da Lobby'ye, antrenmanda Tanıtım'a. */
  private start(intent: MatchIntent): void {
    const session = resetSession(intent);
    this.scene.start(isOnline(session) ? SceneKey.Lobby : SceneKey.Intro);
  }

  private showKeypad(): void {
    if (this.keypad) return;
    const { width, height } = this.scale;
    const panel = this.add.container(width / 2, height / 2);
    const panelWidth = 3 * KEY_SIZE + 4 * KEY_GAP + 200;
    const blocker = this.add
      .rectangle(0, 0, width, height, Colors.background, 0.85)
      .setInteractive(); // arkadaki butonlara dokunmayı engeller
    const bg = this.add
      .rectangle(0, 0, panelWidth, 600, Colors.panel)
      .setStrokeStyle(2, Colors.accent);
    this.codeText = this.add
      .text(0, -250, '', {
        fontFamily: FONT_FAMILY,
        fontSize: FontSize.heading,
        color: TextColors.primary,
      })
      .setOrigin(0.5);
    panel.add([
      blocker,
      bg,
      this.codeText,
      addLabel(this, 0, -205, `${ROOM_CODE_LENGTH} haneli oda kodu`),
    ]);

    DIGITS.forEach((digit, i) => {
      // 1-9 üç sütun, 0 en altta ortada.
      const col = digit === '0' ? 1 : i % 3;
      const row = digit === '0' ? 3 : Math.floor(i / 3);
      const x = (col - 1) * (KEY_SIZE + KEY_GAP);
      const y = -130 + row * (KEY_SIZE + KEY_GAP);
      panel.add(
        new Button(this, x, y, digit, () => this.typeDigit(digit), {
          width: KEY_SIZE,
          height: KEY_SIZE,
        }),
      );
    });
    const sideX = 1.5 * (KEY_SIZE + KEY_GAP) + 60;
    panel.add(
      new Button(this, sideX, -130 + 3 * (KEY_SIZE + KEY_GAP), 'Sil', () => this.erase(), {
        width: 110,
      }),
    );
    this.joinButton = new Button(this, -90, 240, 'Katıl', () => this.join(), { width: 160 });
    panel.add([
      this.joinButton,
      new Button(this, 90, 240, 'Vazgeç', () => this.hideKeypad(), { width: 160 }),
    ]);

    this.keypad = panel;
    this.refreshCode();
  }

  private hideKeypad(): void {
    this.keypad?.destroy();
    this.keypad = undefined;
    this.codeText = undefined;
    this.joinButton = undefined;
    this.code = '';
  }

  private onKey(event: KeyboardEvent): void {
    if (!this.keypad) return;
    if (/^[0-9]$/.test(event.key)) this.typeDigit(event.key);
    else if (event.key === 'Backspace') this.erase();
    else if (event.key === 'Enter') this.join();
    else if (event.key === 'Escape') this.hideKeypad();
  }

  private typeDigit(digit: string): void {
    if (this.code.length >= ROOM_CODE_LENGTH) return;
    this.code += digit;
    this.refreshCode();
  }

  private erase(): void {
    this.code = this.code.slice(0, -1);
    this.refreshCode();
  }

  private join(): void {
    if (this.code.length !== ROOM_CODE_LENGTH) return;
    const code = this.code;
    this.hideKeypad();
    this.start({ kind: 'join', code });
  }

  private refreshCode(): void {
    this.codeText?.setText(this.code.padEnd(ROOM_CODE_LENGTH, '_').split('').join(' '));
    this.joinButton?.setEnabled(this.code.length === ROOM_CODE_LENGTH);
  }
}
