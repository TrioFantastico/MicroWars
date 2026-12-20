import Phaser from 'phaser';
import { sound } from '../audio/SoundManager';
import { countUpResources, popIn } from '../ui/resultFx';
import { displayName } from '../ui/names';
import { addResourceLabel } from '../ui/ResourceText';
import {
  balance,
  createDefaultVillage,
  type RaidResult,
  type VillageLayout,
} from '@microwars/shared';
import { getSession, resetSession, SceneKey } from '../flow/session';
import { raidEndReasonText, raidSummary } from '../raid/raid';
import { Button } from '../ui/Button';
import { buttonRowX } from '../ui/layout';
import type { ReplayView } from '../raid/replay';
import { addLabel, addTitle } from '../ui/text';
import { FONT_FAMILY, FontSize, TextColors } from '../ui/theme';

/** Yerleşim (px). */
const TITLE_Y = 64;
const REASON_Y = 140;
const ROW_Y = 220;
const ROW_GAP = 48;
const BUTTON_Y = 640;
const BUTTON_DX = 160;
const BUTTON_WIDTH = 260;

/** Baskın Sonucu: yıkılan yapılar, verilen hasar ve ham ganimet (sim'in RaidResult'ından). */
/** Zafer sesi bir sonuç için bir kez (tekrardan dönünce çalmaz). */
let celebrated: RaidResult | null = null;

export class RaidResultScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.RaidResult);
  }

  create(data: { village?: VillageLayout; replay?: Pick<ReplayView, 'input' | 'commands'> }): void {
    const { width } = this.scale;
    const session = getSession();
    const result = session.raidResult;
    popIn(this, addTitle(this, 'Baskın Sonucu', TITLE_Y));
    if (!result) {
      addTitle(this, 'Sonuç bekleniyor', REASON_Y);
    } else {
      const summary = raidSummary(result, data.village ?? createDefaultVillage(balance));
      addLabel(this, width / 2, REASON_Y, raidEndReasonText(result.reason), TextColors.primary);
      const rows = [
        `Yıkılan yapılar: ${summary.destroyed.length ? summary.destroyed.map(displayName).join(', ') : 'yok'}`,
        `Verilen hasar: ${Math.round(summary.totalDamage)}`,
        `Ganimet: ${Math.floor(summary.loot.gold)} altın, ${Math.floor(summary.loot.wood)} odun`,
      ];
      if (celebrated !== result) {
        celebrated = result;
        sound.play('victory');
      }
      rows.forEach((row, i) =>
        addResourceLabel(
          this,
          width / 2,
          ROW_Y + i * ROW_GAP,
          row,
          TextColors.primary,
          FontSize.body,
          FONT_FAMILY,
        ),
      );
    }
    const buttons: { label: string; onClick: () => void }[] = [
      {
        label: 'Tekrar Oyna',
        onClick: () => {
          resetSession(session.intent);
          this.scene.start(SceneKey.Intro);
        },
      },
    ];
    const replay = data.replay;
    if (result && replay) {
      buttons.push({
        label: 'Tekrar İzle',
        onClick: () => {
          const view: ReplayView = {
            ...replay,
            viewer: 'attacker',
            back: { scene: SceneKey.RaidResult, data },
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
}
