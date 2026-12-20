import Phaser from 'phaser';
import { balance, type Vec2, type VillageStructure } from '@microwars/shared';
import { SceneKey } from '../flow/session';
import { CameraControls } from '../iso/CameraControls';
import { cssToCamera, screenToCamera, type Viewport } from '../iso/camera';
import type { ScreenBox } from '../iso/projection';
import { getDeviceId } from '../net/device';
import { SERVER_URL, serverEndpoints } from '../net/serverUrl';
import { addChampionThumb } from '../sprites/championSprites';
import { Button } from '../ui/Button';
import { displayName } from '../ui/names';
import { addResourceLabel, ResourceText } from '../ui/ResourceText';
import { addLabel, addTitle } from '../ui/text';
import { depthFromScreenY, DepthLayer } from '../iso/depth';
import { SoundToggle } from '../ui/SoundToggle';
import { Colors, FONT_FAMILY, FontSize, MIN_TOUCH, TextColors } from '../ui/theme';
import { footprintCorners } from '../village/projection';
import { structureSizeOf, type StructureView } from '../village/StructureView';
import { VillageView } from '../village/VillageView';
import {
  fetchVillageScreen,
  saveVillage,
  unlockChampion,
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
  inFootprint,
  toPutBody,
  undo,
  validateDraft,
  type VillageDraft,
} from './draft';
import { championUnlockRows, unlockErrorText } from './champions';
import { screenToTile, screenToVillagePoint } from './tilePick';
import { boundsOf, pickAt, rectContains, spriteHit } from './structurePick';
import { isRateLimited, NET_ERROR_TEXT } from '../net/errors';
import { markUnlocked, setUnlockedChampions } from './unlockStore';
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
  nameDy: 100,
  hintDy: 135,
  levelDy: 180,
  statsDy: 225,
  costDy: 285,
  buttonDy: 345,
  reasonDy: 405,
} as const;
/** Rozetin dokunma alanı: ekranda en az bu kadar piksel kare (görsel boyutu değişmez). */
const BADGE_TOUCH_SCREEN_PX = 44;
/** Savunma seviye rozeti: yarı saydam koyu zeminli küçük yazı. */
const BADGE = { background: 'rgba(27, 31, 42, 0.85)', padding: { x: 5, y: 1 } } as const;
/** Panelin üstündeki sekmeler: Yapılar, Şampiyonlar (px). */
const TABS = { dy: 40, gap: 8, underlineDy: 34, underlineHeight: 4 } as const;
/** Şampiyonlar sekmesindeki satırlar (px; dy satır merkezine göre). */
const CHAMPION_ROW = {
  firstDy: 130,
  height: 100,
  thumbSize: 56,
  fallbackRadius: 16,
  textGap: 8,
  nameDy: -14,
  costDy: 12,
  reasonDy: 34,
  buttonWidth: 72,
} as const;
/** Alt çubuk: Geri Al, Sıfırla, Kaydet ve doğrulama / kayıt mesajı. */
const BOTTOM_BAR = { height: 96, margin: 24, buttonWidth: 150, buttonGap: 16 } as const;
/** Köy kutusunun üst/alt çubuk ve panelden uzaklığı; kutu oranı izdüşüm gereği 2:1. */
const VILLAGE_MARGIN = 16;
const BOX_ASPECT = 2;
/** Sürükleme eşiği, ekran (CSS) pikseli; oyun pikseline displayScale ile çevrilir. */
const DRAG_THRESHOLD_PX = 10;
/** Sürüklerken diğer yapıların saydamlığı. */
const DRAG_FADE_ALPHA = 0.5;
const SELECTION_LINE = { width: 2, alpha: 1 } as const;
const MESSAGE_Y = 300;
const ERROR_BUTTON_Y = 420;
const UNREACHABLE_TEXT = 'Sunucuya bağlanılamadı';
const connectionErrorText = (error: unknown): string =>
  isRateLimited(error) ? NET_ERROR_TEXT.rateLimited : UNREACHABLE_TEXT;
const SAVED_TEXT = 'Kaydedildi';
const SAVING_TEXT = 'Kaydediliyor…';
const UPGRADE_TEXT = 'Yükselt';
const UPGRADING_TEXT = 'Yükseltiliyor…';
const UPGRADED_TEXT = 'Yükseltildi';
const TAB_STRUCTURES_TEXT = 'Yapılar';
const TAB_CHAMPIONS_TEXT = 'Şampiyonlar';
const UNLOCK_TEXT = 'Aç';
const UNLOCKED_TEXT = 'Açık';
const UNLOCKING_TEXT = 'Açılıyor…';
const UNLOCK_DONE_TEXT = 'Açıldı';
const MENU_TEXT = 'Menü';
const MENU_CONFIRM_TEXT = 'Kaydetmeden çık?';
const HINT_NONE = 'Taşımak için bir savunmayı sürükle';
const HINT_DEFENSE = 'Sürükleyerek taşı';
const HINT_FIXED = 'Taşınamaz';
type PanelTab = 'structures' | 'champions';

interface ChampionRowView {
  id: string;
  cost: ResourceText;
  reason: Phaser.GameObjects.Text;
  button: Button;
}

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
 * Köy ana kamerada (zoom ve kaydırma: CameraControls); UI ayrı kamerada (PhaseScene kalıbı).
 * Girdi ekran noktasını `toPlane` ile köyün çizildiği düzleme çevirir.
 */
export class VillageScene extends Phaser.Scene {
  private ui!: Phaser.GameObjects.Container;
  private uiCamera!: Phaser.Cameras.Scene2D.Camera;
  private status?: Phaser.GameObjects.Text;
  private menuButton!: Button;
  private alive = false;

  private view?: VillageView;
  private controls?: CameraControls;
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
  private panelCost?: ResourceText;
  private panelReason?: Phaser.GameObjects.Text;
  private upgradeButton?: Button;
  private resources?: ResourceText;
  private undoButton?: Button;
  private resetButton?: Button;
  private saveButton?: Button;
  private tab: PanelTab = 'structures';
  private tabButtons?: Record<PanelTab, Button>;
  private tabUnderline?: Phaser.GameObjects.Rectangle;
  private structurePanel?: Phaser.GameObjects.Container;
  private championPanel?: Phaser.GameObjects.Container;
  private championRows: ChampionRowView[] = [];
  /** Sağ panel içeriğinin (sekmeler, satırlar) üstü; ses butonunun altından başlar. */
  private panelTop = TOP_BAR_HEIGHT;
  /** Savunmaların seviye rozetleri (yapı id'sine göre). */
  private badges = new Map<string, Phaser.GameObjects.Text>();

  constructor() {
    super(SceneKey.Village);
  }

  create(): void {
    this.alive = true;
    this.view = undefined;
    this.controls = undefined;
    this.draft = undefined;
    this.selectedId = null;
    this.press = null;
    this.dragging = false;
    this.busy = false;
    this.menuArmed = false;
    this.notice = null;
    this.tinted = null;
    this.tab = 'structures';
    this.championRows = [];
    this.panelTop = TOP_BAR_HEIGHT;
    this.badges = new Map();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.alive = false;
      this.controls?.destroy();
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
      if (this.alive) this.showUnreachable(error);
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
    setUnlockedChampions(player.unlockedChampions);
    this.draft = createDraft(village);
    this.terrainKey = positionsKey(this.draft);
    const { width, height } = this.scale;

    this.view = new VillageView(this, village, balance.village.entryLane, this.villageBox());
    // Seçim çerçevesi zeminin üstünde, yapıların altında.
    this.selection = this.add.graphics();
    this.view.ground.add(this.selection);
    for (const s of this.draft.structures) {
      if (isDefenseType(s.type)) this.badges.set(s.id, this.createBadge());
    }
    this.uiCamera.ignore([...this.view.objects, ...this.badges.values()]);
    this.menuButton.setVisible(true);

    this.panelTop = this.panelTopBelowSoundToggle();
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
      this.panelTop + PANEL.nameDy,
      '',
      TextColors.primary,
    );
    this.panelHint = addLabel(this, panelCenter, this.panelTop + PANEL.hintDy, '').setWordWrapWidth(
      PANEL.width - 2 * PANEL.padding,
    );
    const panelLine = (dy: number, color?: string) =>
      addLabel(this, panelCenter, this.panelTop + dy, '', color).setWordWrapWidth(
        PANEL.width - 2 * PANEL.padding,
      );
    this.panelLevel = panelLine(PANEL.levelDy, TextColors.primary);
    this.panelStats = panelLine(PANEL.statsDy);
    this.panelCost = addResourceLabel(
      this,
      panelCenter,
      this.panelTop + PANEL.costDy,
      '',
      TextColors.primary,
      FontSize.small,
      FONT_FAMILY,
    );
    this.panelReason = panelLine(PANEL.reasonDy, TextColors.warning);
    this.upgradeButton = new Button(
      this,
      panelCenter,
      this.panelTop + PANEL.buttonDy,
      UPGRADE_TEXT,
      () => void this.upgrade(),
      { width: PANEL.width - 2 * PANEL.padding },
    );
    this.resources = addResourceLabel(
      this,
      width - RESOURCES_RIGHT_MARGIN,
      TOP_BAR_Y,
      '',
      TextColors.primary,
      FontSize.small,
      FONT_FAMILY,
    ).setOrigin(1);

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
      ...this.createTabs(panelX),
      (this.structurePanel = this.add.container(0, 0, [
        this.panelName,
        this.panelHint,
        this.panelLevel,
        this.panelStats,
        this.panelCost,
        this.upgradeButton,
        this.panelReason,
      ])),
      (this.championPanel = this.createChampionPanel(panelX)),
      this.message,
      this.undoButton,
      this.resetButton,
      this.saveButton,
    ]);

    this.controls = new CameraControls(this, this.viewport, {
      inMap: (p) => this.inVillageArea(p),
      cancelGesture: () => this.cancelDrag(),
    });
    this.input.on(Phaser.Input.Events.POINTER_WHEEL, this.onWheel, this);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    this.refresh();
  }

  /**
   * Panel içeriğinin üstü: sekmeler (yükseklik MIN_TOUCH) ses butonunun dokunma alanının altından
   * başlar. Buton StatusScene'de; ölçüsü oradaki nesneden okunur. Buton yoksa üst çubuğun altı.
   */
  private panelTopBelowSoundToggle(): number {
    const toggle = this.scene
      .get(SceneKey.Status)
      ?.children.list.find((o): o is SoundToggle => o instanceof SoundToggle);
    if (!toggle) return TOP_BAR_HEIGHT;
    const tabTop = TOP_BAR_HEIGHT + TABS.dy - MIN_TOUCH / 2;
    return TOP_BAR_HEIGHT + Math.max(0, toggle.getBounds().bottom + TABS.gap - tabTop);
  }

  /** Seviye rozeti; yeri refresh'te savunmanın taban karosuna göre verilir. */
  private createBadge(): Phaser.GameObjects.Text {
    return this.add
      .text(0, 0, '', {
        fontFamily: FONT_FAMILY,
        fontSize: FontSize.tiny,
        color: TextColors.primary,
        backgroundColor: BADGE.background,
        padding: BADGE.padding,
      })
      .setOrigin(0.5, 1)
      .setDepth(depthFromScreenY(0, DepthLayer.effect));
  }

  /** Panelin üstündeki iki sekme ve etkin sekmenin altındaki çizgi. */
  private createTabs(panelX: number): Phaser.GameObjects.GameObject[] {
    const y = this.panelTop + TABS.dy;
    const tabWidth = (PANEL.width - 2 * PANEL.padding - TABS.gap) / 2;
    const tabX = (k: number) => panelX + PANEL.padding + tabWidth / 2 + k * (tabWidth + TABS.gap);
    const tab = (k: number, text: string, key: PanelTab) =>
      new Button(this, tabX(k), y, text, () => this.setTab(key), {
        width: tabWidth,
        fontSize: FontSize.tiny,
      });
    this.tabButtons = {
      structures: tab(0, TAB_STRUCTURES_TEXT, 'structures'),
      champions: tab(1, TAB_CHAMPIONS_TEXT, 'champions'),
    };
    this.tabUnderline = this.add.rectangle(
      tabX(0),
      y + TABS.underlineDy,
      tabWidth,
      TABS.underlineHeight,
      Colors.accent,
    );
    return [this.tabButtons.structures, this.tabButtons.champions, this.tabUnderline];
  }

  /** balance'taki her şampiyon için bir satır: görsel (yoksa daire), ad, bedel, Aç/Açık, neden. */
  private createChampionPanel(panelX: number): Phaser.GameObjects.Container {
    const panel = this.add.container(0, 0);
    const left = panelX + PANEL.padding;
    const textX = left + CHAMPION_ROW.thumbSize + CHAMPION_ROW.textGap;
    const buttonX = panelX + PANEL.width - PANEL.padding - CHAMPION_ROW.buttonWidth / 2;
    const text = (x: number, y: number, size: string, color: string) =>
      this.add.text(x, y, '', { fontFamily: FONT_FAMILY, fontSize: size, color }).setOrigin(0, 0.5);
    this.championRows = championUnlockRows(this.player!).map(({ id }, k) => {
      const y = this.panelTop + CHAMPION_ROW.firstDy + k * CHAMPION_ROW.height;
      const thumbX = left + CHAMPION_ROW.thumbSize / 2;
      const thumb =
        addChampionThumb(this, id, thumbX, y, CHAMPION_ROW.thumbSize) ??
        this.add.circle(thumbX, y, CHAMPION_ROW.fallbackRadius, Colors.ownUnit);
      const name = text(textX, y + CHAMPION_ROW.nameDy, FontSize.small, TextColors.primary).setText(
        displayName(id),
      );
      const cost = new ResourceText(this, textX, y + CHAMPION_ROW.costDy, '', {
        fontFamily: FONT_FAMILY,
        fontSize: FontSize.tiny,
        color: TextColors.muted,
      }).setOrigin(0);
      const reason = text(left, y + CHAMPION_ROW.reasonDy, FontSize.tiny, TextColors.warning)
        .setOrigin(0, 0)
        .setWordWrapWidth(PANEL.width - 2 * PANEL.padding);
      const button = new Button(this, buttonX, y, UNLOCK_TEXT, () => void this.unlock(id), {
        width: CHAMPION_ROW.buttonWidth,
        fontSize: FontSize.small,
      });
      panel.add([thumb, name, cost, reason, button]);
      return { id, cost, reason, button };
    });
    return panel;
  }

  private setTab(tab: PanelTab): void {
    this.tab = tab;
    this.refresh();
  }

  /** Köy alanında mı (çubuklar ve panel dışında). */
  private inVillageArea(p: Vec2): boolean {
    const { width, height } = this.scale;
    return p.x < width - PANEL.width && p.y > TOP_BAR_HEIGHT && p.y < height - BOTTOM_BAR.height;
  }

  /** Köyün görünür alanı: çubukların arası, panelin solu. */
  private get viewport(): Viewport {
    const { width, height } = this.scale;
    return {
      width,
      height,
      topBar: TOP_BAR_HEIGHT,
      bottomBar: BOTTOM_BAR.height,
      rightBar: PANEL.width,
    };
  }

  /** Ekran noktası → köyün çizildiği düzlem (zoom ve kaydırma çözülmüş). */
  private toPlane(p: Vec2): Vec2 {
    return this.controls ? screenToCamera(p, this.controls.view, this.viewport) : p;
  }

  private onDown(pointer: Phaser.Input.Pointer): void {
    if (this.controls?.down(pointer)) return;
    const { view, draft } = this;
    if (!view || !draft || this.busy) return;
    const p = { x: pointer.x, y: pointer.y };
    if (!this.inVillageArea(p)) return;
    const onPlane = this.toPlane(p);
    const at = screenToVillagePoint(onPlane, view.village, view.iso);
    // Rozet her zaman en üstte: örtülmüş savunmaya ulaşmak için önce rozete bakılır.
    const hitId = pickAt(
      onPlane,
      [...this.badges].map(([id, badge]) => ({
        id,
        bounds: badge.getBounds(),
        depth: view.structure(id)?.depth ?? 0,
      })),
      draft.structures.map((s) => {
        const sv = view.structure(s.id);
        return {
          id: s.id,
          inFootprint: inFootprint(s, at),
          visualHit: sv ? this.visualHit(sv) : () => false,
          depth: sv?.depth ?? 0,
        };
      }),
      cssToCamera(BADGE_TOUCH_SCREEN_PX, this.controls?.view.zoom ?? 1, this.scale.displayScale.x),
    );
    const hit = draft.structures.find((s) => s.id === hitId);
    this.selectedId = hit?.id ?? null;
    // Yapıya basınca bilgisi görünsün diye Yapılar sekmesine geçilir.
    if (hit) this.tab = 'structures';
    this.press =
      hit && isDefenseType(hit.type)
        ? { id: hit.id, type: hit.type, start: p, grab: { x: hit.x - at.x, y: hit.y - at.y } }
        : null;
    this.refresh();
  }

  /** Yapı görselinin noktada dolu olup olmadığı: sprite'ta saydam olmayan piksel, yoksa kutu. */
  private visualHit(sv: StructureView): (p: Vec2) => boolean {
    const bounds = boundsOf(sv.outline);
    const frame = sv.spriteFrame;
    if (!bounds) return () => false;
    if (!frame) return (p) => rectContains(bounds, p);
    const area = { bounds, frameSize: frame.frameSize };
    return (p) =>
      spriteHit(area, p, (x, y) => this.textures.getPixelAlpha(x, y, frame.key, frame.frame));
  }

  /** Sürüklerken taşınan dışındaki yapılar yarı saydam; null hepsini eski hâline döndürür. */
  private fadeOthers(draggedId: string | null): void {
    const { view, draft } = this;
    if (!view || !draft) return;
    for (const s of draft.structures) {
      const faded = draggedId !== null && s.id !== draggedId;
      view.structure(s.id)?.container.setAlpha(faded ? DRAG_FADE_ALPHA : 1);
    }
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    if (this.controls?.move(pointer)) return;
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
      this.fadeOthers(press.id);
    }
    this.dragTo(p);
  }

  /** Sürüklenen savunma ekran noktasının altındaki karoya oturur. */
  private dragTo(p: Vec2): void {
    const { view, press, dragBase } = this;
    if (!view || !press || !dragBase) return;
    const at = this.toPlane(p);
    const target = screenToTile(at, press.type, view.village, view.iso, press.grab);
    this.apply(moveDefense(dragBase, press.id, target));
  }

  private onWheel(pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number): void {
    const p = { x: pointer.x, y: pointer.y };
    if (!this.controls || !this.inVillageArea(p)) return;
    this.controls.wheel(pointer, dy);
    if (this.dragging) this.dragTo(p);
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    if (this.controls?.up(pointer, this.dragging)) return;
    this.endDrag();
  }

  /** İkinci parmak indi: yapı sürükleme başındaki yerine döner (geri alma adımı da kalmaz). */
  private cancelDrag(): void {
    if (this.dragging && this.dragBase) this.draft = this.dragBase;
    this.endDrag();
  }

  private endDrag(): void {
    const wasDragging = this.dragging;
    if (wasDragging) {
      this.view?.showGrid(false);
      this.fadeOthers(null);
    }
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
      this.notice = { text: connectionErrorText(error), color: TextColors.warning };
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
      this.notice = { text: connectionErrorText(error), color: TextColors.warning };
    }
    if (!this.alive) return;
    this.busy = false;
    this.refresh();
  }

  /** Şampiyon kilidini açar; yanıt gelene kadar her şey kapalı. */
  private async unlock(id: string): Promise<void> {
    const { player } = this;
    if (!player || this.busy || this.tab !== 'champions') return;
    const row = championUnlockRows(player).find((r) => r.id === id);
    if (!row || row.unlocked || row.blocked) return;
    this.busy = true;
    this.notice = { text: UNLOCKING_TEXT, color: TextColors.muted };
    this.refresh();
    try {
      const { token, result } = await unlockChampion(
        serverEndpoints(SERVER_URL).http,
        getDeviceId(),
        this.token,
        id,
      );
      this.token = token;
      if (!this.alive) return;
      if (result.ok) {
        this.player = result.player;
        setUnlockedChampions(result.player.unlockedChampions);
        this.notice = {
          text: `${displayName(id)}: ${UNLOCK_DONE_TEXT}`,
          color: TextColors.primary,
        };
      } else {
        // Liste eskiyse sunucu "zaten açık" der: istemci de açık sayar, bakiye değişmez.
        if (result.error.code === 'alreadyUnlocked') {
          this.player = { ...player, unlockedChampions: [...player.unlockedChampions, id] };
          markUnlocked(id);
        }
        this.notice = { text: unlockErrorText(result.error), color: TextColors.warning };
      }
    } catch (error) {
      console.warn('şampiyon açılamadı', error);
      this.notice = { text: connectionErrorText(error), color: TextColors.warning };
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
      // Rozet görselin tepesine değil, taban karosunun ön köşesine: alçak görselde havada kalmaz,
      // komşu yapının üstüne düşmez; sprite yoksa (renkli kutu) da aynı yerde durur.
      const badge = this.badges.get(s.id);
      if (badge) {
        const front = footprintCorners(s, structureSizeOf(s.type), view.village, view.iso).reduce(
          (a, b) => (b.y > a.y ? b : a),
        );
        badge.setPosition(front.x, front.y).setText(String(s.level ?? 1));
      }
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

    this.panelName?.setText(selected ? displayName(selected.type) : '');
    this.panelHint?.setText(
      !selected ? HINT_NONE : isDefenseType(selected.type) ? HINT_DEFENSE : HINT_FIXED,
    );
    this.refreshUpgrade(selected && isDefenseType(selected.type) ? selected : undefined, dirty);
    this.refreshTabs();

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

  /** Etkin sekmenin paneli görünür; Şampiyonlar satırları bakiyeye ve açık listeye göre. */
  private refreshTabs(): void {
    const { player, tabButtons } = this;
    if (!player || !tabButtons) return;
    const onChampions = this.tab === 'champions';
    this.structurePanel?.setVisible(!onChampions);
    this.championPanel?.setVisible(onChampions);
    this.tabUnderline?.setX(tabButtons[this.tab].x);
    const rows = championUnlockRows(player);
    for (const view of this.championRows) {
      const row = rows.find((r) => r.id === view.id);
      if (!row) continue;
      view.cost.setText(`${row.cost} altın`);
      view.button
        .setText(row.unlocked ? UNLOCKED_TEXT : UNLOCK_TEXT)
        .setEnabled(!row.unlocked && !row.blocked && !this.busy);
      view.reason.setText(row.blocked ?? '');
    }
  }

  private showUnreachable(error: unknown): void {
    const { width } = this.scale;
    this.status?.setText(connectionErrorText(error)).setColor(TextColors.warning);
    this.ui.add(
      new Button(this, width / 2, ERROR_BUTTON_Y, MENU_TEXT, () => this.scene.start(SceneKey.Menu)),
    );
  }
}

/** Yapı konumlarının anahtarı (zemin süsleri bu konumlara göre çizilir). */
const positionsKey = (draft: VillageDraft): string =>
  draft.structures.map((s) => `${s.id}:${s.x},${s.y}`).join(';');
