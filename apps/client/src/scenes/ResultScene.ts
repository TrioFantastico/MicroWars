import Phaser from 'phaser';
import { sound } from '../audio/SoundManager';
import { countUpResources, popIn } from '../ui/resultFx';
import { displayName } from '../ui/names';
import { addResourceLabel } from '../ui/ResourceText';
import type { SlotSurvivors } from '@microwars/shared';
import { endReasonText } from '../battle/resultText';
import { getSession, isOnline, resetSession, SceneKey } from '../flow/session';
import { defenderReport, reportRows } from '../raid/report';
import { leaveMatch } from '../net/OnlineMatch';
import { Button } from '../ui/Button';
import { buttonRowX } from '../ui/layout';
import { replayViewer, type ReplayView } from '../raid/replay';
import { SIDE_COLORS, type Side } from '../ui/side';
import { addLabel, addTitle } from '../ui/text';
import { FONT_FAMILY, FontSize, TextColors } from '../ui/theme';

/** Yerleşim (px). */
const OUTCOME_Y = 150;
const REASON_Y = 210;
const COLUMN_DX = 240;
const COLUMN_HEAD_Y = 280;
const ROW_Y = 320;
const ROW_GAP = 36;
const REPORT_ROW_GAP = 48;
/** Savunanın raporu: kayıp büyük başlık, altında meydan ödülü, sonra özet. */
const DEFENDER = { headlineY: 280, prizeY: 340, netY: 390, rowsY: 450 } as const;
const BUTTON_Y = 640;
const BUTTON_DX = 160;
const BUTTON_WIDTH = 260;

/** Sonuç sesi bir sonuç için bir kez (rapor gelince sahne yeniden açılır). */
let lastOutcomeKey: string | null = null;

const toCss = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/**
 * Savaş sonucu: kazanan, bitiş nedeni ve iki tarafın slot başına sağ kalanları (sim'den).
 * Online'da rapor (sunucunun 'report' mesajı) gelince savaş, baskın ve kazanç satırları;
 * rapor gelince sahne yeniden açılır.
 */
export class ResultScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Result);
  }

  create(): void {
    const { width } = this.scale;
    const session = getSession();
    const report = isOnline(session) ? session.report : undefined;
    const result = report?.battle ?? session.battleResult;

    addTitle(this, 'Sonuç', 64);
    if (!result) {
      addTitle(this, 'Sonuç bekleniyor', OUTCOME_Y);
    } else {
      const won = result.winner === session.team;
      popIn(this, addTitle(this, won ? 'Zafer!' : 'Yenilgi', OUTCOME_Y));
      const key = `${result.winner}:${result.reason}:${result.endTick}`;
      if (key !== lastOutcomeKey) {
        lastOutcomeKey = key;
        sound.play(won ? 'victory' : 'defeat');
      }
      addLabel(this, width / 2, REASON_Y, endReasonText(result.reason, won), TextColors.primary);
      const defender = report ? defenderReport(report, session.team) : null;
      if (defender) {
        addTitle(this, defender.headline, DEFENDER.headlineY);
        this.label(DEFENDER.prizeY, defender.prize, TextColors.primary);
        this.label(DEFENDER.netY, defender.net, TextColors.primary);
        defender.rows.forEach((row, i) =>
          this.label(DEFENDER.rowsY + i * REPORT_ROW_GAP, row, TextColors.muted),
        );
      } else if (report) {
        reportRows(report, session.team).forEach((row, i) =>
          this.label(COLUMN_HEAD_Y + i * REPORT_ROW_GAP, row, TextColors.primary),
        );
      } else {
        const enemy = session.team === 0 ? 1 : 0;
        this.addColumn(width / 2 - COLUMN_DX, 'own', result.slots[session.team]);
        this.addColumn(width / 2 + COLUMN_DX, 'enemy', result.slots[enemy]);
      }
    }
    if (isOnline(session) && !report) {
      addLabel(this, width / 2, BUTTON_Y - ROW_GAP * 2, 'Rapor bekleniyor', TextColors.muted);
    }

    // Online oda tek maçlıktır: yeni maç Menü'den (Menü odadan çıkar).
    const online = isOnline(session);
    const defended = report ? defenderReport(report, session.team) !== null : false;
    const buttons: { label: string; onClick: () => void }[] = [];
    if (defended) {
      // Köy ekranı Menü'den geçmez: eski odadan burada çıkılır.
      buttons.push({
        label: 'Köyümü Güçlendir',
        onClick: () => {
          leaveMatch();
          this.scene.start(SceneKey.Village);
        },
      });
    } else if (!online) {
      buttons.push({
        label: 'Tekrar Oyna',
        onClick: () => {
          // Aynı (kayıtlı) kadroyla yeni antrenman.
          resetSession(session.intent);
          this.scene.start(SceneKey.Intro);
        },
      });
    }
    const replay = report?.replay;
    if (report && replay) {
      buttons.push({
        label: 'Tekrar İzle',
        onClick: () => {
          // Maç bitti (rapor geldi): oda kapanınca izlerken hata ekranı açılmasın.
          leaveMatch();
          const view: ReplayView = {
            input: replay.input,
            commands: replay.commands,
            viewer: replayViewer(report, session.team),
            back: { scene: SceneKey.Result },
          };
          this.scene.start(SceneKey.Raid, { replay: view });
        },
      });
    }
    buttons.push({ label: 'Menü', onClick: () => this.scene.start(SceneKey.Menu) });
    buttonRowX(buttons.length, width / 2, BUTTON_DX * 2).forEach(
      (x, i) =>
        new Button(this, x, BUTTON_Y, buttons[i]!.label, buttons[i]!.onClick, {
          width: BUTTON_WIDTH,
        }),
    );
    countUpResources(this);
  }

  private addColumn(x: number, side: Side, slots: readonly SlotSurvivors[]): void {
    const style = (color: string) => ({
      fontFamily: FONT_FAMILY,
      fontSize: FontSize.body,
      color,
    });
    this.add
      .text(
        x,
        COLUMN_HEAD_Y,
        side === 'own' ? 'Sen' : 'Rakip',
        style(toCss(SIDE_COLORS[side].unit)),
      )
      .setOrigin(0.5);
    slots.forEach((s, i) => {
      this.add
        .text(
          x,
          ROW_Y + i * ROW_GAP,
          `${displayName(s.championId)}: ${s.survivors.length} / ${s.startCount}`,
          style(TextColors.primary),
        )
        .setOrigin(0.5);
    });
  }

  /** Ortalı rapor satırı; altın/odun ikonlu. */
  private label(y: number, text: string, color: string): void {
    addResourceLabel(this, this.scale.width / 2, y, text, color, FontSize.small, FONT_FAMILY);
  }
}
