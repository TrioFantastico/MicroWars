import Phaser from 'phaser';
import { balance, type ChampionId } from '@microwars/shared';
import { getSession, isOnline, SceneKey, updateSession } from '../flow/session';
import {
  addToDraft,
  canAdd,
  clearSlot,
  emptyDraft,
  isComplete,
  type SquadDraft,
} from '../flow/squad';
import { Button } from '../ui/Button';
import { addLabel, addTitle } from '../ui/text';

const SLOT_SIZE = 140;
const SLOT_GAP = 16;
const CHAMPION_WIDTH = 200;

export class SquadScene extends Phaser.Scene {
  private draft: SquadDraft = [];
  private slotButtons: Button[] = [];
  private championButtons = new Map<ChampionId, Button>();
  private confirmButton?: Button;

  constructor() {
    super(SceneKey.Squad);
  }

  create(): void {
    const rules = balance.squad;
    this.draft = emptyDraft(rules);
    this.slotButtons = [];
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
    }

    const championIds = Object.keys(balance.champions);
    const listWidth = championIds.length * CHAMPION_WIDTH + (championIds.length - 1) * SLOT_GAP;
    championIds.forEach((id, i) => {
      const x = cx - listWidth / 2 + CHAMPION_WIDTH / 2 + i * (CHAMPION_WIDTH + SLOT_GAP);
      const behavior = balance.champions[id]?.behavior ?? '';
      this.championButtons.set(
        id,
        new Button(this, x, 460, `${id}\n${behavior}`, () => this.onChampion(id), {
          width: CHAMPION_WIDTH,
          height: 100,
        }),
      );
    });

    new Button(this, cx - 160, 620, 'Geri', () => this.scene.start(SceneKey.Menu), { width: 240 });
    this.confirmButton = new Button(this, cx + 160, 620, 'Kilitle', () => this.confirm(), {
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

  private confirm(): void {
    if (!isComplete(this.draft)) return;
    updateSession({ squad: this.draft });
    // Online'da kadro kilitlenince bağlanılır; sonrasını sunucunun aşaması sürer.
    this.scene.start(isOnline(getSession()) ? SceneKey.Lobby : SceneKey.Intro);
  }

  private refresh(): void {
    this.draft.forEach((id, slot) => this.slotButtons[slot]?.setText(id ?? '+'));
    for (const [id, button] of this.championButtons) {
      button.setEnabled(canAdd(this.draft, id, balance.squad));
    }
    this.confirmButton?.setEnabled(isComplete(this.draft));
  }
}
