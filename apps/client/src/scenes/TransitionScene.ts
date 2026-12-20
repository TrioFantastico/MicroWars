import Phaser from 'phaser';
import { balance } from '@microwars/shared';
import { transition } from '@microwars/sim';
import { getSession, SceneKey, updateSession } from '../flow/session';
import { MS_PER_SECOND } from '../flow/time';
import { transitionRows, type TransitionRow } from '../raid/transitionSummary';
import { Button } from '../ui/Button';
import { Countdown } from '../ui/Countdown';
import { SIDE_COLORS } from '../ui/side';
import { addLabel, addTitle } from '../ui/text';
import { Colors, FONT_FAMILY, FontSize, TextColors } from '../ui/theme';

/** Yerleşim (px). */
const TITLE_Y = 64;
const HINT_Y = 120;
const TIMER = { x: 1200, y: 32 } as const;
const TABLE = { top: 190, rowGap: 64, nameX: 300, countX: 560, barX: 760 } as const;
const HP_BAR = { width: 240, height: 14 } as const;
const BUTTON_Y = 640;
const BUTTON_DX = 160;
const BUTTON_WIDTH = 260;

/**
 * Geçiş (antrenman, yalnız kazanan): sim'in geçiş sonucunu gösterir; slot başına sağ kalan,
 * geri dönen ve baskına giden can. Süre dolunca baskına geçilir; Vazgeç savaş Sonuç'una gider.
 * Kural hesaplamaz: sonuç @microwars/sim transition'dan.
 */
export class TransitionScene extends Phaser.Scene {
  private countdown?: Countdown;
  private leaving = false;

  constructor() {
    super(SceneKey.Transition);
  }

  create(): void {
    this.leaving = false;
    const { width } = this.scale;
    const battle = getSession().battleResult;
    if (!battle) {
      this.scene.start(SceneKey.Result);
      return;
    }
    const result = transition(battle, balance);
    updateSession({ transitionResult: result, raidResult: undefined });

    addTitle(this, 'Geçiş', TITLE_Y);
    addLabel(this, width / 2, HINT_Y, 'Sağ kalanlar iyileşti, bazı ölenler geri döndü.');
    this.addHeader();
    transitionRows(result).forEach((row, i) =>
      this.addRow(row, TABLE.top + (i + 1) * TABLE.rowGap),
    );

    this.countdown = new Countdown(
      this,
      TIMER.x,
      TIMER.y,
      Date.now() + balance.timings.transitionSeconds * MS_PER_SECOND,
      () => this.go(SceneKey.Raid),
    );
    new Button(this, width / 2 - BUTTON_DX, BUTTON_Y, 'Baskına Git', () => this.go(SceneKey.Raid), {
      width: BUTTON_WIDTH,
    });
    new Button(this, width / 2 + BUTTON_DX, BUTTON_Y, 'Vazgeç', () => this.go(SceneKey.Result), {
      width: BUTTON_WIDTH,
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.countdown?.stop());
  }

  private go(key: SceneKey): void {
    if (this.leaving) return;
    this.leaving = true;
    this.countdown?.stop();
    this.scene.start(key);
  }

  private addHeader(): void {
    const y = TABLE.top;
    this.text(TABLE.nameX, y, 'Slot', TextColors.muted);
    this.text(TABLE.countX, y, 'Sağ kalan + dönen', TextColors.muted);
    this.text(TABLE.barX + HP_BAR.width / 2, y, 'Can', TextColors.muted);
  }

  private addRow(row: TransitionRow, y: number): void {
    this.text(TABLE.nameX, y, row.championId, TextColors.primary);
    this.text(TABLE.countX, y, `${row.survivors} + ${row.revived}`, TextColors.primary);
    this.add.rectangle(TABLE.barX, y, HP_BAR.width, HP_BAR.height, Colors.hpBack).setOrigin(0, 0.5);
    this.add
      .rectangle(TABLE.barX, y, HP_BAR.width * row.hpRatio, HP_BAR.height, SIDE_COLORS.own.unit)
      .setOrigin(0, 0.5);
  }

  private text(x: number, y: number, s: string, color: string): void {
    this.add
      .text(x, y, s, { fontFamily: FONT_FAMILY, fontSize: FontSize.body, color })
      .setOrigin(0.5);
  }
}
