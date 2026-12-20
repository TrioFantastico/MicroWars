import Phaser from 'phaser';
import { balance, type ChampionId } from '@microwars/shared';
import { getSavedSquad, SceneKey, setSavedSquad } from '../flow/session';
import { addToDraft, canAdd, clearSlot, isComplete, type SquadDraft } from '../flow/squad';
import { addChampionThumb, setChampionThumb } from '../sprites/championSprites';
import { Button } from '../ui/Button';
import { addLabel, addTitle } from '../ui/text';

const SLOT_SIZE = 140;
const SLOT_GAP = 16;
const CHAMPION_WIDTH = 200;
const CHAMPION_HEIGHT = 100;
/** Küçük idle görselleri: slotta yazının üstünde, şampiyon butonunda solda (px). */
const SLOT_THUMB = { size: 96, dy: -14, labelDy: 48 } as const;
const CHAMPION_THUMB = { size: 88, dx: -54, labelDx: 36 } as const;

export class SquadScene extends Phaser.Scene {
  private draft: SquadDraft = [];
  private slotButtons: Button[] = [];
  private slotThumbs: Phaser.GameObjects.Sprite[] = [];
  private championButtons = new Map<ChampionId, Button>();
  private confirmButton?: Button;

  constructor() {
    super(SceneKey.Squad);
  }

  create(): void {
    const rules = balance.squad;
    this.draft = getSavedSquad();
    this.slotButtons = [];
    this.slotThumbs = [];
    this.championButtons.clear();
    const { width } = this.scale;
    const cx = width / 2;

    addTitle(this, 'Kadro');
    addLabel(
      this,
      cx,
      130,
      `${rules.slotCount} slot, aynı şampiyon en fazla ${rules.maxSameChampion} kez`,
    );

    const slotsWidth = rules.slotCount * SLOT_SIZE + (rules.slotCount - 1) * SLOT_GAP;
    for (let slot = 0; slot < rules.slotCount; slot++) {
      const x = cx - slotsWidth / 2 + SLOT_SIZE / 2 + slot * (SLOT_SIZE + SLOT_GAP);
      this.slotButtons.push(
        new Button(this, x, 260, '', () => this.onSlot(slot), {
          width: SLOT_SIZE,
          height: SLOT_SIZE,
        }),
      );
      const thumb = this.add.sprite(x, 260 + SLOT_THUMB.dy, '__DEFAULT').setVisible(false);
      this.slotThumbs.push(thumb);
    }

    const championIds = Object.keys(balance.champions);
    const listWidth = championIds.length * CHAMPION_WIDTH + (championIds.length - 1) * SLOT_GAP;
    championIds.forEach((id, i) => {
      const x = cx - listWidth / 2 + CHAMPION_WIDTH / 2 + i * (CHAMPION_WIDTH + SLOT_GAP);
      const behavior = balance.champions[id]?.behavior ?? '';
      const button = new Button(this, x, 460, `${id}\n${behavior}`, () => this.onChampion(id), {
        width: CHAMPION_WIDTH,
        height: CHAMPION_HEIGHT,
      });
      if (addChampionThumb(this, id, x + CHAMPION_THUMB.dx, 460, CHAMPION_THUMB.size)) {
        button.setLabelOffset(CHAMPION_THUMB.labelDx, 0);
      }
      this.championButtons.set(id, button);
    });

    new Button(this, cx - 160, 620, 'Vazgeç', () => this.scene.start(SceneKey.Menu), {
      width: 240,
    });
    this.confirmButton = new Button(this, cx + 160, 620, 'Kaydet', () => this.save(), {
      width: 240,
    });
    this.refresh();
  }

  private onChampion(id: ChampionId): void {
    this.draft = addToDraft(this.draft, id, balance.squad);
    this.refresh();
  }

  private onSlot(slot: number): void {
    this.draft = clearSlot(this.draft, slot);
    this.refresh();
  }

  /** Eksik kadro kaydedilmez; kayıt sonrası Menü. */
  private save(): void {
    if (!isComplete(this.draft) || !setSavedSquad(this.draft)) return;
    this.scene.start(SceneKey.Menu);
  }

  private refresh(): void {
    this.draft.forEach((id, slot) => {
      const button = this.slotButtons[slot];
      const thumb = this.slotThumbs[slot];
      if (!button || !thumb) return;
      const shown = setChampionThumb(thumb, id ?? null, SLOT_THUMB.size);
      button.setText(id ?? '+').setLabelOffset(0, shown ? SLOT_THUMB.labelDy : 0);
    });
    for (const [id, button] of this.championButtons) {
      button.setEnabled(canAdd(this.draft, id, balance.squad));
    }
    this.confirmButton?.setEnabled(isComplete(this.draft));
  }
}
