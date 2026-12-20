import Phaser from 'phaser';
import { balance, type Vec2, type VillageStructure } from '@microwars/shared';
import { SceneKey } from '../flow/session';
import type { ScreenBox } from '../iso/projection';
import { getDeviceId } from '../net/device';
import { SERVER_URL, serverEndpoints } from '../net/serverUrl';
import { Button } from '../ui/Button';
import { addLabel, addTitle } from '../ui/text';
import { Colors, FONT_FAMILY, FontSize, TextColors } from '../ui/theme';
import { footprintCorners } from '../village/projection';
import { structureSizeOf } from '../village/StructureView';
import { VillageView } from '../village/VillageView';
import {
  fetchVillageScreen,
  saveVillage,
  upgradeDefense,
  type PlayerSummary,
  type VillageScreenData,
} from './api';
import {
  createDraft,
  isDefenseType,
  isDirty,
  moveDefense,
  reset,
  structureAt,
  toPutBody,
  undo,
  validateDraft,
  type VillageDraft,
} from './draft';
import { screenToTile, screenToVillagePoint } from './tilePick';
import { defenseUpgradeInfo, formatStatChange, resourceLabel, upgradeErrorText } from './upgrade';

/** Görsel sabitler (oyun değeri değil). */
const TOP_BAR_HEIGHT = 64;
const TOP_BAR_Y = TOP_BAR_HEIGHT / 2;
const BAR_ALPHA = 0.85;
const MENU_BUTTON = { x: 130, width: 230 } as const;
const RESOURCES_RIGHT_MARGIN = 24;
/** Sağdaki yapı paneli (px); satırların üst çubuktan uzaklığı. */
const PANEL = {
  width: 260,
  padding: 24,
  titleDy: 40,
  nameDy: 100,
  hintDy: 135,
  levelDy: 180,
  statsDy: 225,
  costDy: 285,
  buttonDy: 345,
  reasonDy: 405,
} as const;
/** Alt çubuk: Geri Al, Sıfırla, Kaydet ve doğrulama / kayıt mesajı. */
const BOTTOM_BAR = { height: 96, margin: 24, buttonWidth: 150, buttonGap: 16 } as const;
/** Köy kutusunun üst/alt çubuk ve panelden uzaklığı; kutu oranı izdüşüm gereği 2:1. */
const VILLAGE_MARGIN = 16;
const BOX_ASPECT = 2;
/** Sürükleme eşiği, ekran (CSS) pikseli; oyun pikseline displayScale ile çevrilir. */
const DRAG_THRESHOLD_PX = 10;
const SELECTION_LINE = { width: 2, alpha: 1 } as const;
const MESSAGE_Y = 300;
const ERROR_BUTTON_Y = 420;
const UNREACHABLE_TEXT = 'Sunucuya bağlanılamadı';
const SAVED_TEXT = 'Kaydedildi';
const SAVING_TEXT = 'Kaydediliyor…';
const UPGRADE_TEXT = 'Yükselt';
const UPGRADING_TEXT = 'Yükseltiliyor…';
const UPGRADED_TEXT = 'Yükseltildi';
const MENU_TEXT = 'Menü';
const MENU_CONFIRM_TEXT = 'Kaydetmeden çık?';
const HINT_NONE = 'Taşımak için bir savunmayı sürükle';
const HINT_DEFENSE = 'Sürükleyerek taşı';
const HINT_FIXED = 'Taşınamaz';
/** Panelde gösterilen yapı adları (görsel metin); listede yoksa tür id'si. */
const STRUCTURE_LABELS: Readonly<Record<string, string>> = {
  belediye: 'Belediye',
  altin_madeni: 'Altın Madeni',
  oduncu: 'Oduncu',
  okcu_kulesi: 'Okçu Kulesi',
  havan: 'Havan',
  barikat: 'Barikat',
};

interface Press {
  id: string;
  type: string;
  start: Vec2;
  /** Tutulan noktadan yapı merkezine kayma (köy birimi). */
  grab: Vec2;
}

/**
 * Köy ekranı: oyuncunun köyü, üst şeritte altın/odun, sağda yapı paneli, altta Geri Al / Sıfırla /
 * Kaydet. Savunmalar sürüklenerek taşınır (taslak `draft.ts`), Kaydet `PUT /me/village`.
 * Köy ana kamerada (dönüşümsüz, kendi kutusunda); UI ayrı kamerada (PhaseScene kalıbı).
 */
export class VillageScene extends Phaser.Scene {
  private ui!: Phaser.GameObjects.Container;
  private uiCamera!: Phaser.Cameras.Scene2D.Camera;
  private status?: Phaser.GameObjects.Text;
  private menuButton!: Button;
  private alive = false;

  private view?: VillageView;
  private draft?: VillageDraft;
  private token = '';
  private selection?: Phaser.GameObjects.Graphics;
  private selectedId: string | null = null;
  private press: Press | null = null;
  private dragging = false;
  /** Sürükleme başındaki taslak; her hareket ondan türetilir (tek geri alma adımı). */
  private dragBase?: VillageDraft;
  /** Kayıt veya yükseltme isteği sürüyor; yanıt gelene kadar düzenleme ve butonlar kapalı. */
  private busy = false;
  private menuArmed = false;
  /** Kayıt sonucu mesajı; taslak değişince silinir. */
  private notice: { text: string; color: string } | null = null;
  private tinted: string | null = null;
  private player?: PlayerSummary;
  /** Zemin süslerinin çizildiği yapı konumları; değişince zemin yeniden çizilir. */
  private terrainKey = '';

  private message?: Phaser.GameObjects.Text;
  private panelName?: Phaser.GameObjects.Text;
  private panelHint?: Phaser.GameObjects.Text;
  private panelLevel?: Phaser.GameObjects.Text;
  private panelStats?: Phaser.GameObjects.Text;
  private panelCost?: Phaser.GameObjects.Text;
  private panelReason?: Phaser.GameObjects.Text;
  private upgradeButton?: Button;
  private resources?: Phaser.GameObjects.Text;
  private undoButton?: Button;
  private resetButton?: Button;
  private saveButton?: Button;

  constructor() {
    super(SceneKey.Village);
  }

  create(): void {
    this.alive = true;
    this.view = undefined;
    this.draft = undefined;
    this.selectedId = null;
    this.press = null;
    this.dragging = false;
    this.busy = false;
    this.menuArmed = false;
    this.notice = null;
    this.tinted = null;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.alive = false;
    });
    const { width, height } = this.scale;

    this.menuButton = new Button(this, MENU_BUTTON.x, TOP_BAR_Y, MENU_TEXT, () => this.onMenu(), {
      width: MENU_BUTTON.width,
    }).setVisible(false);
    this.ui = this.add.container(0, 0);
    this.ui.add([
      this.add.rectangle(0, 0, width, TOP_BAR_HEIGHT, Colors.background, BAR_ALPHA).setOrigin(0),
      addTitle(this, 'Köyüm', TOP_BAR_Y),
      this.menuButton,
    ]);
    this.status = addLabel(this, width / 2, MESSAGE_Y, 'Yükleniyor…', TextColors.primary);
    this.ui.add(this.status);

    this.uiCamera = this.cameras.add(0, 0, width, height);
    this.cameras.main.ignore(this.ui);

    void this.fetchData();
  }

  private async fetchData(): Promise<void> {
    let data: VillageScreenData;
    try {
      data = await fetchVillageScreen(serverEndpoints(SERVER_URL).http, getDeviceId());
    } catch (error) {
      console.warn('köy ekranı yüklenemedi', error);
      if (this.alive) this.showUnreachable();
      return;
    }
    if (this.alive) this.showVillage(data);
  }

  /** Köyün oturduğu kutu: üst çubuk, alt çubuk ve panel arasındaki alana sığan 2:1 dikdörtgen. */
  private villageBox(): ScreenBox {
    const { width, height } = this.scale;
    const areaWidth = width - PANEL.width - 2 * VILLAGE_MARGIN;
    const areaHeight = height - TOP_BAR_HEIGHT - BOTTOM_BAR.height - 2 * VILLAGE_MARGIN;
    const boxWidth = Math.min(areaWidth, areaHeight * BOX_ASPECT);
    const boxHeight = boxWidth / BOX_ASPECT;
    return {
      left: VILLAGE_MARGIN + (areaWidth - boxWidth) / 2,
      top: TOP_BAR_HEIGHT + VILLAGE_MARGIN + (areaHeight - boxHeight) / 2,
      width: boxWidth,
      height: boxHeight,
    };
  }

  private showVillage({ token, player, village }: VillageScreenData): void {
    this.status?.destroy();
    this.token = token;
    this.player = player;
    this.draft = createDraft(village);
    this.terrainKey = positionsKey(this.draft);
    const { width, height } = this.scale;

    this.view = new VillageView(this, village, balance.village.entryLane, this.villageBox());
    // Seçim çerçevesi zeminin üstünde, yapıların altında.
    this.selection = this.add.graphics();
    this.view.ground.add(this.selection);
    this.uiCamera.ignore(this.view.objects);
    this.menuButton.setVisible(true);

    const panelX = width - PANEL.width;
    const panelCenter = panelX + PANEL.width / 2;
    const barTop = height - BOTTOM_BAR.height;
    const barY = barTop + BOTTOM_BAR.height / 2;
    const step = BOTTOM_BAR.buttonWidth + BOTTOM_BAR.buttonGap;
    const saveX = panelX - BOTTOM_BAR.margin - BOTTOM_BAR.buttonWidth / 2;
    const button = (x: number, text: string, onClick: () => void) =>
      new Button(this, x, barY, text, onClick, { width: BOTTOM_BAR.buttonWidth });
    this.saveButton = button(saveX, 'Kaydet', () => void this.save());
    this.resetButton = button(saveX - step, 'Sıfırla', () => this.apply(reset(this.draft!)));
    this.undoButton = button(saveX - 2 * step, 'Geri Al', () => this.apply(undo(this.draft!)));
    const messageWidth = saveX - 2 * step - BOTTOM_BAR.buttonWidth / 2 - 2 * BOTTOM_BAR.margin;
    this.message = this.add
      .text(BOTTOM_BAR.margin, barY, '', {
        fontFamily: FONT_FAMILY,
        fontSize: FontSize.small,
        color: TextColors.warning,
        wordWrap: { width: messageWidth },
      })
      .setOrigin(0, 0.5);
    this.panelName = addLabel(
      this,
      panelCenter,
      TOP_BAR_HEIGHT + PANEL.nameDy,
      '',
      TextColors.primary,
    );
    this.panelHint = addLabel(
      this,
      panelCenter,
      TOP_BAR_HEIGHT + PANEL.hintDy,
      '',
    ).setWordWrapWidth(PANEL.width - 2 * PANEL.padding);
    const panelLine = (dy: number, color?: string) =>
      addLabel(this, panelCenter, TOP_BAR_HEIGHT + dy, '', color).setWordWrapWidth(
        PANEL.width - 2 * PANEL.padding,
      );
    this.panelLevel = panelLine(PANEL.levelDy, TextColors.primary);
    this.panelStats = panelLine(PANEL.statsDy);
    this.panelCost = panelLine(PANEL.costDy, TextColors.primary);
    this.panelReason = panelLine(PANEL.reasonDy, TextColors.warning);
    this.upgradeButton = new Button(
      this,
      panelCenter,
      TOP_BAR_HEIGHT + PANEL.buttonDy,
      UPGRADE_TEXT,
      () => void this.upgrade(),
      { width: PANEL.width - 2 * PANEL.padding },
    );
    this.resources = addLabel(
      this,
      width - RESOURCES_RIGHT_MARGIN,
      TOP_BAR_Y,
      '',
      TextColors.primary,
    ).setOrigin(1, 0.5);

    this.ui.add([
      this.resources,
      this.add
        .rectangle(
          panelX,
          TOP_BAR_HEIGHT,
          PANEL.width,
          height - TOP_BAR_HEIGHT,
          Colors.panel,
          BAR_ALPHA,
        )
        .setOrigin(0),
      this.add
        .rectangle(0, barTop, panelX, BOTTOM_BAR.height, Colors.background, BAR_ALPHA)
        .setOrigin(0),
      addLabel(this, panelCenter, TOP_BAR_HEIGHT + PANEL.titleDy, 'Yapılar', TextColors.primary),
      this.panelName,
      this.panelHint,
      this.panelLevel,
      this.panelStats,
      this.panelCost,
      this.upgradeButton,
      this.panelReason,
      this.message,
      this.undoButton,
      this.resetButton,
      this.saveButton,
    ]);

    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    this.refresh();
  }

  /** Köy alanında mı (çubuklar ve panel dışında). */
  private inVillageArea(p: Vec2): boolean {
    const { width, height } = this.scale;
    return p.x < width - PANEL.width && p.y > TOP_BAR_HEIGHT && p.y < height - BOTTOM_BAR.height;
  }

  private onDown(pointer: Phaser.Input.Pointer): void {
    const { view, draft } = this;
    if (!view || !draft || this.busy) return;
    const p = { x: pointer.x, y: pointer.y };
    if (!this.inVillageArea(p)) return;
    const at = screenToVillagePoint(p, view.village, view.iso);
    const hit = structureAt(draft, at);
    this.selectedId = hit?.id ?? null;
    this.press =
      hit && isDefenseType(hit.type)
        ? { id: hit.id, type: hit.type, start: p, grab: { x: hit.x - at.x, y: hit.y - at.y } }
        : null;
    this.refresh();
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    const { view, press } = this;
    if (!view || !press || !this.draft) return;
    const p = { x: pointer.x, y: pointer.y };
    if (!this.dragging) {
      const distance = Phaser.Math.Distance.Between(p.x, p.y, press.start.x, press.start.y);
      // FIT ölçeklemede oyun pikseli ekran pikselinden küçük/büyük olabilir.
      if (distance / this.scale.displayScale.x <= DRAG_THRESHOLD_PX) return;
      this.dragging = true;
      this.dragBase = this.draft;
      view.showGrid(true);
    }
    const target = screenToTile(p, press.type, view.village, view.iso, press.grab);
    this.apply(moveDefense(this.dragBase!, press.id, target));
  }

  private onUp(): void {
    const wasDragging = this.dragging;
    if (wasDragging) this.view?.showGrid(false);
    this.dragging = false;
    this.dragBase = undefined;
    this.press = null;
    // Bırakınca zemin süsleri yeni konumlara göre yeniden çizilir (refresh içinde).
    if (wasDragging) this.refresh();
  }

  /** Taslağı değiştirir; gerçekten değiştiyse kayıt mesajı silinir. */
  private apply(next: VillageDraft): void {
    if (next !== this.draft) this.notice = null;
    this.draft = next;
    this.refresh();
  }

  private async save(): Promise<void> {
    const draft = this.draft;
    if (!draft || this.busy) return;
    this.busy = true;
    this.notice = { text: SAVING_TEXT, color: TextColors.muted };
    this.refresh();
    try {
      const { token, result } = await saveVillage(
        serverEndpoints(SERVER_URL).http,
        getDeviceId(),
        this.token,
        toPutBody(draft),
      );
      this.token = token;
      if (!this.alive) return;
      if (result.ok) {
        this.draft = createDraft(result.village);
        this.notice = { text: SAVED_TEXT, color: TextColors.primary };
      } else {
        this.notice = { text: result.error.message, color: TextColors.warning };
      }
    } catch (error) {
      console.warn('köy kaydedilemedi', error);
      this.notice = { text: UNREACHABLE_TEXT, color: TextColors.warning };
    }
    if (!this.alive) return;
    this.busy = false;
    this.refresh();
  }

  /** Seçili savunmayı bir seviye yükseltir; yanıt gelene kadar buton kapalı (çift istek iki seviye atlar). */
  private async upgrade(): Promise<void> {
    const { draft, player } = this;
    const selected = draft?.structures.find((s) => s.id === this.selectedId);
    if (!draft || !player || !selected || !isDefenseType(selected.type) || this.busy) return;
    if (defenseUpgradeInfo(selected, player, isDirty(draft)).blocked) return;
    this.busy = true;
    this.notice = { text: UPGRADING_TEXT, color: TextColors.muted };
    this.refresh();
    try {
      const { token, result } = await upgradeDefense(
        serverEndpoints(SERVER_URL).http,
        getDeviceId(),
        this.token,
        selected.id,
      );
      this.token = token;
      if (!this.alive) return;
      if (result.ok) {
        this.player = result.player;
        this.draft = createDraft(result.village);
        this.notice = { text: UPGRADED_TEXT, color: TextColors.primary };
      } else {
        this.notice = { text: upgradeErrorText(result.error), color: TextColors.warning };
      }
    } catch (error) {
      console.warn('savunma yükseltilemedi', error);
      this.notice = { text: UNREACHABLE_TEXT, color: TextColors.warning };
    }
    if (!this.alive) return;
    this.busy = false;
    this.refresh();
  }

  private onMenu(): void {
    if (this.draft && isDirty(this.draft) && !this.menuArmed) {
      this.menuArmed = true;
      this.menuButton.setText(MENU_CONFIRM_TEXT);
      return;
    }
    this.scene.start(SceneKey.Menu);
  }

  /** Taslağı görünüme, butonlara, panele ve mesaja yansıtır. */
  private refresh(): void {
    const { view, draft } = this;
    if (!view || !draft) return;
    for (const s of draft.structures) {
      view.moveStructure(s.id, s);
      view.structure(s.id)?.setBadge(isDefenseType(s.type) ? String(s.level ?? 1) : null);
    }
    // Süsler yapı altına gelmesin: sürükleme bitince (her harekette değil) zemin yeniden çizilir.
    const key = positionsKey(draft);
    if (!this.dragging && key !== this.terrainKey) {
      this.terrainKey = key;
      view.redrawTerrain(draft.structures);
    }
    const dirty = isDirty(draft);
    const validation = validateDraft(draft);

    // Geçersizken seçili savunma (yoksa son taşınan) kırmızı tonlanır.
    const selected = draft.structures.find((s) => s.id === this.selectedId);
    const culprit =
      selected && isDefenseType(selected.type) ? selected.id : (draft.history.at(-1)?.id ?? null);
    const tinted = validation.ok ? null : culprit;
    if (tinted !== this.tinted) {
      if (this.tinted) view.structure(this.tinted)?.setTint(null);
      if (tinted) view.structure(tinted)?.setTint(Colors.dropInvalid);
      this.tinted = tinted;
    }

    this.undoButton?.setEnabled(draft.history.length > 0 && !this.busy);
    this.resetButton?.setEnabled(dirty && !this.busy);
    this.saveButton?.setEnabled(dirty && validation.ok && !this.busy);
    if (!dirty && this.menuArmed) {
      this.menuArmed = false;
      this.menuButton.setText(MENU_TEXT);
    }

    const notice = validation.ok
      ? this.notice
      : { text: validation.error, color: TextColors.warning };
    this.message?.setText(notice?.text ?? '').setColor(notice?.color ?? TextColors.warning);

    this.panelName?.setText(selected ? (STRUCTURE_LABELS[selected.type] ?? selected.type) : '');
    this.panelHint?.setText(
      !selected ? HINT_NONE : isDefenseType(selected.type) ? HINT_DEFENSE : HINT_FIXED,
    );
    this.refreshUpgrade(selected && isDefenseType(selected.type) ? selected : undefined, dirty);

    const g = this.selection!;
    g.clear();
    if (selected) {
      const corners = footprintCorners(
        selected,
        structureSizeOf(selected.type),
        view.village,
        view.iso,
      );
      g.lineStyle(SELECTION_LINE.width, Colors.accent, SELECTION_LINE.alpha);
      g.beginPath();
      corners.forEach((c, k) => (k === 0 ? g.moveTo(c.x, c.y) : g.lineTo(c.x, c.y)));
      g.closePath();
      g.strokePath();
    }
  }

  /** Bakiye ve seçili savunmanın yükseltme bilgisi (seviye, stat farkı, bedel, buton, neden). */
  private refreshUpgrade(defense: VillageStructure | undefined, dirty: boolean): void {
    const { player } = this;
    if (!player) return;
    this.resources?.setText(`Altın: ${player.gold}   Odun: ${player.wood}`);
    const info = defense && defenseUpgradeInfo(defense, player, dirty);
    const next = info?.next;
    this.panelLevel?.setText(info ? `Sv ${info.level}/${info.maxLevel}` : '');
    this.panelStats?.setText(
      next ? [`Sv ${info.level + 1}:`, ...next.stats.map(formatStatChange)].join('\n') : '',
    );
    this.panelCost?.setText(
      next ? `Bedel: ${next.cost.amount} ${resourceLabel(next.cost.resource)}` : '',
    );
    this.upgradeButton
      ?.setVisible(info !== undefined)
      .setEnabled(!!info && !info.blocked && !this.busy);
    this.panelReason?.setText(info?.blocked ?? '');
  }

  private showUnreachable(): void {
    const { width } = this.scale;
    this.status?.setText(UNREACHABLE_TEXT).setColor(TextColors.warning);
    this.ui.add(
      new Button(this, width / 2, ERROR_BUTTON_Y, MENU_TEXT, () => this.scene.start(SceneKey.Menu)),
    );
  }
}

/** Yapı konumlarının anahtarı (zemin süsleri bu konumlara göre çizilir). */
const positionsKey = (draft: VillageDraft): string =>
  draft.structures.map((s) => `${s.id}:${s.x},${s.y}`).join(';');
