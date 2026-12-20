import Phaser from 'phaser';
import { balance, type ChampionId } from '@microwars/shared';
import { getSavedSquad, SceneKey, setSavedSquad } from '../flow/session';
import { addToDraft, canAdd, clearSlot, isComplete, type SquadDraft } from '../flow/squad';
import { addChampionThumb, setChampionThumb } from '../sprites/championSprites';
import { Button } from '../ui/Button';
import { displayName } from '../ui/names';
import { addLabel, addTitle } from '../ui/text';
import { TextColors } from '../ui/theme';
import { addLockIcon } from '../villageScreen/lockIcon';
import {
  getUnlockedChampions,
  isLocked,
  loadUnlockedChampions,
  lockedInSquad,
} from '../villageScreen/unlockStore';

const SLOT_SIZE = 140;
const SLOT_GAP = 16;
const CHAMPION_WIDTH = 200;
const CHAMPION_HEIGHT = 100;
/** Küçük idle görselleri: slotta yazının üstünde, şampiyon butonunda solda (px). */
const SLOT_THUMB = { size: 96, dy: -14, labelDy: 48 } as const;
const CHAMPION_THUMB = { size: 88, dx: -54, labelDx: 36 } as const;
/** Kilitli şampiyon: gri ton, köşede kilit, altında "Köyde aç" (px). */
const LOCKED_TINT = 0x666666;
const LOCK_INSET = 16;
const LOCKED_HINT_DY = 68;
const WARNING_Y = 165;
const LOCKED_HINT_TEXT = 'Köyde aç';
const LOCKED_SQUAD_TEXT = 'Kadronda kilitli şampiyon var';

interface ChampionView {
  button: Button;
  thumb: Phaser.GameObjects.Sprite | null;
  lock: Phaser.GameObjects.Graphics;
  hint: Phaser.GameObjects.Text;
}

export class SquadScene extends Phaser.Scene {
  private draft: SquadDraft = [];
  private slotButtons: Button[] = [];
  private slotThumbs: Phaser.GameObjects.Sprite[] = [];
  private championViews = new Map<ChampionId, ChampionView>();
  private slotLocks: Phaser.GameObjects.Graphics[] = [];
  private warning?: Phaser.GameObjects.Text;
  private confirmButton?: Button;

  constructor() {
    super(SceneKey.Squad);
  }

  create(): void {
    const rules = balance.squad;
    this.draft = getSavedSquad();
    this.slotButtons = [];
    this.slotThumbs = [];
    this.championViews.clear();
    this.slotLocks = [];
    let alive = true;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      alive = false;
    });
    // Açık şampiyonlar bilinmiyorsa yüklenir; gelince kilitler çizilir (ulaşılamazsa kilit yok).
    if (!getUnlockedChampions()) {
      void loadUnlockedChampions().then(() => alive && this.refresh());
    }
    const { width } = this.scale;
    const cx = width / 2;

    addTitle(this, 'Kadro');
    addLabel(
      this,
      cx,
      130,
      `${rules.slotCount} slot, aynı şampiyon en fazla ${rules.maxSameChampion} kez`,
    );
    this.warning = addLabel(this, cx, WARNING_Y, '', TextColors.warning);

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
      const half = SLOT_SIZE / 2 - LOCK_INSET;
      this.slotLocks.push(addLockIcon(this, x + half, 260 - half).setVisible(false));
    }

    const championIds = Object.keys(balance.champions);
    const listWidth = championIds.length * CHAMPION_WIDTH + (championIds.length - 1) * SLOT_GAP;
    championIds.forEach((id, i) => {
      const x = cx - listWidth / 2 + CHAMPION_WIDTH / 2 + i * (CHAMPION_WIDTH + SLOT_GAP);
      const behavior = balance.champions[id]?.behavior ?? '';
      const button = new Button(
        this,
        x,
        460,
        `${displayName(id)}\n${behavior}`,
        () => this.onChampion(id),
        {
          width: CHAMPION_WIDTH,
          height: CHAMPION_HEIGHT,
        },
      );
      const thumb = addChampionThumb(this, id, x + CHAMPION_THUMB.dx, 460, CHAMPION_THUMB.size);
      if (thumb) button.setLabelOffset(CHAMPION_THUMB.labelDx, 0);
      const lock = addLockIcon(
        this,
        x + CHAMPION_WIDTH / 2 - LOCK_INSET,
        460 - CHAMPION_HEIGHT / 2 + LOCK_INSET,
      ).setVisible(false);
      const hint = addLabel(this, x, 460 + LOCKED_HINT_DY, LOCKED_HINT_TEXT).setVisible(false);
      this.championViews.set(id, { button, thumb, lock, hint });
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
    if (isLocked(id, getUnlockedChampions())) return;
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

  /** Kilitli şampiyon seçilemez; kayıtlı kadrodaki kilitli şampiyon kalır, gri ve uyarılı görünür. */
  private refresh(): void {
    const unlocked = getUnlockedChampions();
    this.draft.forEach((id, slot) => {
      const button = this.slotButtons[slot];
      const thumb = this.slotThumbs[slot];
      if (!button || !thumb) return;
      const shown = setChampionThumb(thumb, id ?? null, SLOT_THUMB.size);
      button.setText(id ? displayName(id) : '+').setLabelOffset(0, shown ? SLOT_THUMB.labelDy : 0);
      const locked = id !== null && id !== undefined && isLocked(id, unlocked);
      if (locked) thumb.setTint(LOCKED_TINT);
      else thumb.clearTint();
      this.slotLocks[slot]?.setVisible(locked);
    });
    for (const [id, { button, thumb, lock, hint }] of this.championViews) {
      const locked = isLocked(id, unlocked);
      button.setEnabled(!locked && canAdd(this.draft, id, balance.squad));
      if (locked) thumb?.setTint(LOCKED_TINT);
      else thumb?.clearTint();
      lock.setVisible(locked);
      hint.setVisible(locked);
    }
    this.warning?.setText(lockedInSquad(this.draft, unlocked).length > 0 ? LOCKED_SQUAD_TEXT : '');
    this.confirmButton?.setEnabled(isComplete(this.draft));
  }
}
