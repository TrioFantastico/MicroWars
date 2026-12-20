import Phaser from 'phaser';
import { sound } from '../audio/SoundManager';
import { balance, defaultPlacements, type SlotIndex, type Vec2 } from '@microwars/shared';
import { currentArena, getSession, isOnline, SceneKey, updateSession } from '../flow/session';
import { currentMatch } from '../net/OnlineMatch';
import { depthFromScreenY, DepthLayer } from '../iso/depth';
import {
  clampView,
  FULL_VIEW,
  isDoubleTap,
  pinchView,
  screenToCamera,
  touchRadii,
  wheelView,
  type CameraView,
  type FingerPair,
  type Tap,
} from '../iso/camera';
import { screenToWorld } from '../iso/projection';
import {
  addGroup,
  canDropAt,
  canUndo,
  clampSplit,
  draftFromPlacements,
  halfOf,
  moveGroup,
  remaining,
  toPlacements,
  undo,
  withdrawGroup,
  type PlacementDraft,
} from '../placement/draft';
import { previewFormation } from '../placement/formation';
import { groupScreenRadii, groupWorldRadius } from '../placement/groupShape';
import { addChampionFigure, addChampionThumb } from '../sprites/championSprites';
import { Button } from '../ui/Button';
import { displayName } from '../ui/names';
import { SIDE_COLORS } from '../ui/side';
import { Colors, FONT_FAMILY, FontSize, TextColors } from '../ui/theme';
import { BOTTOM_BAR_HEIGHT, PhaseScene, TOP_BAR_HEIGHT } from './PhaseScene';

/** Girdi eşikleri (oyun değeri değil). */
const LONG_PRESS_MS = 350;
/** Ekran (CSS) pikseli; oyun pikseline displayScale ile çevrilir. */
const DRAG_THRESHOLD_PX = 10;
/** Bundan uzun basış dokunuş (tap) sayılmaz. */
const TAP_MAX_MS = 250;
/** Bölmek için slotta kalması gereken en az asker. */
const MIN_SPLIT = 2;

/** Alt çubuk yerleşimi (px). */
const CARD = { width: 160, height: 136, gap: 16, left: 40, y: 648 } as const;
const ACTION_BUTTON_WIDTH = 150;
const UNDO_X = 1000;
const READY_X = 1170;
const CARD_NAME_DY = -50;
const CARD_COUNT_DY = -20;
/** Sprite'ı olan şampiyon kartında solda küçük idle görseli; ad ve sayı sağa kayar (px). */
const CARD_THUMB = { size: 64, dx: -46, dy: -36, labelDx: 22 } as const;
/** Kartın alt kısmındaki Böl butonu (yükseklik Button'da en az MIN_TOUCH). */
const SPLIT_BUTTON_DY = 34;
const SPLIT_BUTTON_WIDTH = 120;

/** Bölme paneli: seçili kartın üstünde. */
const SPLIT = { width: 340, height: 72, gapAboveCard: 4 } as const;
const SPLIT_BUTTON = 64;
const SPLIT_HALF_WIDTH = 110;
/** Panel içi yatay konumlar (panel merkezine göre): "-", sayı, "+", "Yarısı". */
const SPLIT_X = { minus: -138, label: -66, plus: 6, half: 107 } as const;

/** İpucu: üst şeridin altında, arenanın sol üst boşluğunda. */
const HINT = { x: 24, y: 84 } as const;
/** Sunucu uyarısı ipucunun altında bu kadar görünür (ms). */
const NOTICE = { dy: 24, ms: 2500 } as const;

/** Rakip slotları: üst sol. */
const OPPONENT = { left: 16, y: 32, width: 68, height: 48, gap: 6 } as const;

/** Görsel saydamlıklar. */
const DEFAULT_ALPHA = 0.35;
const GHOST_ALPHA = 0.55;
const DRAGGED_ALPHA = 0.25;
/** Grup adının en üstteki askerin tabanından yüksekliği (px, asker boyu kadar). */
const LABEL_ABOVE_FEET = 44;
const CARD_EMPTY_ALPHA = 0.5;
const LABEL_GAP = 4;

type Press =
  | { kind: 'card'; slot: SlotIndex; start: Vec2; timer: Phaser.Time.TimerEvent }
  | { kind: 'group'; id: number; start: Vec2 };
type Drag = { kind: 'new'; slot: SlotIndex; count: number } | { kind: 'move'; id: number };

interface CardView {
  bg: Phaser.GameObjects.Rectangle;
  count: Phaser.GameObjects.Text;
  splitButton: Button;
}

/**
 * Yerleşim: alt çubuktaki slot kartlarından arenaya sürükle-bırak, basılı tutarak böl,
 * yerleşmiş grubu taşı veya alt çubuğa bırakıp geri çek, Geri Al, Hazır. İki parmakla veya
 * fare tekerleğiyle yakınlaştır, iki parmakla kaydır, çift dokunuşla tam görünüm.
 * Kurallar saf taslakta (placement/draft); bu sahne yalnızca girdi ve çizim yapar.
 */
export class PlacementScene extends PhaseScene {
  protected readonly heading = 'Yerleşim';
  protected readonly next = SceneKey.Battle;

  private draft!: PlacementDraft;
  private cards: CardView[] = [];
  private undoButton!: Button;
  private splitPanel!: Phaser.GameObjects.Container;
  private splitLabel!: Phaser.GameObjects.Text;
  private split: { slot: SlotIndex; count: number } | null = null;
  private press: Press | null = null;
  private drag: Drag | null = null;
  /** Sürüklenen grubun askerleri (sürükleme başında kurulur, harekette yer değiştirir). */
  private ghost: Figure[] = [];
  /** Kendi yarıya yakın kamera; girdi bu görünüme göre dünyaya çevrilir. */
  private view!: CameraView;
  /** İki parmak hareketi; bütün parmaklar kalkana kadar tek parmak girdisi başlamaz. */
  private pinch: { view: CameraView; from: FingerPair } | null = null;
  private lastTap: Tap | null = null;
  /** İlk başarılı yerleştirmeden sonra gizlenir. */
  private hint!: Phaser.GameObjects.Text;
  /** Her yenilemede yeniden kurulan arena nesneleri (gruplar ve varsayılan önizleme). */
  private groupObjects: Phaser.GameObjects.GameObject[] = [];
  private locked = false;
  /** Sunucuya en son gönderilen yerleşim (JSON); aynısı tekrar gönderilmez. */
  private lastSent = '';
  private readyButton!: Button;
  private notice!: Phaser.GameObjects.Text;
  private noticeTimer?: Phaser.Time.TimerEvent;

  constructor() {
    super(SceneKey.Placement);
  }

  protected durationSeconds(): number {
    return balance.timings.placementSeconds;
  }

  override create(): void {
    const session = getSession();
    this.locked = false;
    this.noticeTimer = undefined;
    this.split = null;
    this.press = null;
    this.drag = null;
    this.pinch = null;
    this.lastTap = null;
    this.cards = [];
    this.groupObjects = [];
    const match = isOnline(session) ? currentMatch() : null;
    // Maça dönülünce bu odada son gönderilen yerleşim geri gelir (yoksa boş).
    this.draft = draftFromPlacements(
      session.squad.map((id) => balance.champions[id]?.capacity ?? 0),
      session.team,
      currentArena(),
      match?.savedPlacements ?? [],
    );
    // Açılıştaki taslak gönderilmez: boş yerleşim sunucudakini ezmesin.
    this.lastSent = JSON.stringify(toPlacements(this.draft));
    super.create();
    this.setView(clampView(this.placementView(), this.viewport));

    this.ghost = [];
    this.arenaView.setGrid('faint');
    this.buildOpponentSlots();
    this.buildSplitPanel();
    this.hint = this.addText(
      HINT.x,
      HINT.y,
      "Askerleri yeşil alana sürükle. Grubu ayırmak için Böl'e bas.",
      FontSize.tiny,
    ).setOrigin(0, 0.5);
    this.ui.add(this.hint);
    if (this.draft.groups.length > 0) this.hint.setVisible(false);
    this.notice = this.addText(HINT.x, HINT.y + NOTICE.dy, '', FontSize.tiny, TextColors.warning)
      .setOrigin(0, 0.5)
      .setVisible(false);
    this.ui.add(this.notice);
    match?.onNotice((text) => this.showNotice(text));

    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    this.input.on(Phaser.Input.Events.POINTER_WHEEL, this.onWheel, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      match?.onNotice(undefined);
      this.input.off(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
      this.input.off(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
      this.input.off(Phaser.Input.Events.POINTER_UP, this.onUp, this);
      this.input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
      this.input.off(Phaser.Input.Events.POINTER_WHEEL, this.onWheel, this);
    });
    this.refresh();
    // Hazır dedikten sonra dönüldü: yerleşim kilitli, rakip beklenir.
    if (match?.ready) {
      this.lock();
      this.hint.setText('Rakip bekleniyor…').setVisible(true);
    }
  }

  /** Alt çubuk: 5 slot kartı, sağda Geri Al ve Hazır. İleri yok. */
  protected override buildBottomBar(): void {
    const session = getSession();
    session.squad.forEach((championId, slot) => {
      const x = this.cardCenterX(slot);
      const bg = this.add
        .rectangle(x, CARD.y, CARD.width, CARD.height, Colors.panel)
        .setStrokeStyle(2, SIDE_COLORS.own.unit);
      const thumb = addChampionThumb(
        this,
        championId,
        x + CARD_THUMB.dx,
        CARD.y + CARD_THUMB.dy,
        CARD_THUMB.size,
      );
      const textX = thumb ? x + CARD_THUMB.labelDx : x;
      const name = this.addText(
        textX,
        CARD.y + CARD_NAME_DY,
        displayName(championId),
        FontSize.small,
      );
      const count = this.addText(textX, CARD.y + CARD_COUNT_DY, '', FontSize.small);
      const splitButton = new Button(
        this,
        x,
        CARD.y + SPLIT_BUTTON_DY,
        'Böl',
        () => this.openSplit(slot),
        { width: SPLIT_BUTTON_WIDTH, fontSize: FontSize.small },
      );
      this.ui.add([bg, ...(thumb ? [thumb] : []), name, count, splitButton]);
      this.cards.push({ bg, count, splitButton });
    });
    this.undoButton = new Button(this, UNDO_X, CARD.y, 'Geri Al', () => this.applyUndo(), {
      width: ACTION_BUTTON_WIDTH,
    });
    this.readyButton = new Button(this, READY_X, CARD.y, 'Hazır', () => this.onReady(), {
      width: ACTION_BUTTON_WIDTH,
    });
    this.ui.add([this.undoButton, this.readyButton]);
  }

  /** Rakibin slotları görünür, dizilimi gizli. */
  private buildOpponentSlots(): void {
    getSession().opponentSquad.forEach((championId, i) => {
      const x = OPPONENT.left + OPPONENT.width / 2 + i * (OPPONENT.width + OPPONENT.gap);
      const capacity = balance.champions[championId]?.capacity ?? 0;
      this.ui.add([
        this.add
          .rectangle(x, OPPONENT.y, OPPONENT.width, OPPONENT.height, Colors.panel)
          .setStrokeStyle(2, SIDE_COLORS.enemy.unit),
        this.addText(x, OPPONENT.y, `${displayName(championId)}\n${capacity}`, FontSize.tiny),
      ]);
    });
  }

  private buildSplitPanel(): void {
    const bg = this.add
      .rectangle(0, 0, SPLIT.width, SPLIT.height, Colors.panel)
      .setStrokeStyle(2, Colors.accent);
    const small = { width: SPLIT_BUTTON, height: SPLIT_BUTTON };
    const minus = new Button(this, SPLIT_X.minus, 0, '-', () => this.changeSplit(-1), small);
    this.splitLabel = this.addText(SPLIT_X.label, 0, '', FontSize.body);
    const plus = new Button(this, SPLIT_X.plus, 0, '+', () => this.changeSplit(1), small);
    const half = new Button(this, SPLIT_X.half, 0, 'Yarısı', () => this.setSplitHalf(), {
      width: SPLIT_HALF_WIDTH,
      height: SPLIT_BUTTON,
    });
    this.splitPanel = this.add.container(0, 0, [bg, minus, this.splitLabel, plus, half]);
    this.splitPanel.setVisible(false);
    this.ui.add(this.splitPanel);
  }

  // ---- Girdi ----

  private onDown(pointer: Phaser.Input.Pointer): void {
    const fingers = this.fingersDown();
    if (fingers.length === 2) {
      this.startPinch([fingers[0]!, fingers[1]!]);
      return;
    }
    this.pinch = null;
    if (this.locked || this.press || this.drag) return;
    const p = { x: pointer.x, y: pointer.y };
    // Butonlar (Böl, panel) tıklamayı kendileri alır; arkadaki kart sürükleme başlatmaz.
    if (this.splitButtonAt(p) !== null) return;
    if (this.split && this.inSplitPanel(p)) return;

    const slot = this.cardAt(p);
    // Panelin dışına basmak paneli kapatır; aynı karttan sürükleme seçili sayıyı korur.
    if (this.split && slot !== this.split.slot) this.closeSplit();
    if (slot !== null) {
      const timer = this.time.delayedCall(LONG_PRESS_MS, () => this.onLongPress(slot));
      this.press = { kind: 'card', slot, start: p, timer };
      return;
    }
    const id = this.groupAt(this.toArena(p));
    if (id !== null) this.press = { kind: 'group', id, start: p };
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    if (this.pinch) {
      const [a, b] = this.fingersDown();
      if (a && b) this.setView(pinchView(this.pinch.view, this.pinch.from, [a, b], this.viewport));
      return;
    }
    if (this.locked) return;
    const p = { x: pointer.x, y: pointer.y };
    if (this.press && !this.drag) {
      const gameDistance = Phaser.Math.Distance.Between(
        p.x,
        p.y,
        this.press.start.x,
        this.press.start.y,
      );
      // FIT ölçeklemede oyun pikseli ekran pikselinden küçük/büyük olabilir.
      if (gameDistance / this.scale.displayScale.x <= DRAG_THRESHOLD_PX) return;
      this.startDrag(this.press);
      this.clearPress();
    }
    if (this.drag) this.drawGhost(p);
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    if (this.pinch) {
      if (this.fingersDown().length === 0) this.pinch = null;
      return;
    }
    if (!this.drag) this.onTap(pointer);
    if (this.locked) return;
    if (this.drag) {
      this.drop({ x: pointer.x, y: pointer.y });
      return;
    }
    // Basılı tutma bırakılınca panel açık kalır; kısa dokunma bir şey değiştirmez.
    this.clearPress();
  }

  /** Ekrana basan parmaklar (fare sayılmaz). */
  private fingersDown(): Vec2[] {
    return [this.input.pointer1, this.input.pointer2]
      .filter((p) => p?.isDown)
      .map((p) => ({ x: p.x, y: p.y }));
  }

  /** İkinci parmak indi: süren basış veya sürükleme iptal, grup eski yerinde kalır. */
  private startPinch(from: FingerPair): void {
    this.clearPress();
    this.lastTap = null;
    if (this.drag) {
      this.drag = null;
      this.clearGhost();
      this.arenaView.setGrid('faint');
      this.refresh();
    }
    this.pinch = { view: this.view, from };
  }

  /** Arenada kısa dokunuş; ikincisi tam görünüme döner. */
  private onTap(pointer: Phaser.Input.Pointer): void {
    const tap = { x: pointer.x, y: pointer.y, at: pointer.upTime };
    const scale = this.scale.displayScale.x;
    const moved = Math.hypot(tap.x - pointer.downX, tap.y - pointer.downY) / scale;
    const inArena = tap.y >= TOP_BAR_HEIGHT && tap.y < this.scale.height - BOTTOM_BAR_HEIGHT;
    const isTap = pointer.upTime - pointer.downTime <= TAP_MAX_MS && moved <= DRAG_THRESHOLD_PX;
    if (!isTap || !inArena || this.inSplitPanel(tap)) {
      this.lastTap = null;
      return;
    }
    const double = isDoubleTap(this.lastTap, tap, scale);
    this.lastTap = double ? null : tap;
    if (double) this.setView(FULL_VIEW(this.viewport));
  }

  private onWheel(pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number): void {
    const p = { x: pointer.x, y: pointer.y };
    this.setView(wheelView(this.view, p, dy, this.viewport));
    if (this.drag) this.drawGhost(p);
  }

  private setView(view: CameraView): void {
    this.view = view;
    this.applyView(view);
  }

  private onLongPress(slot: SlotIndex): void {
    if (this.press?.kind !== 'card' || this.press.slot !== slot || this.drag) return;
    this.press = null;
    this.openSplit(slot);
  }

  /** Bölme panelini kartın üstünde açar; varsayılan sayı kalanın yarısı. */
  private openSplit(slot: SlotIndex): void {
    if (this.locked || this.drag) return;
    const left = remaining(this.draft, slot);
    if (left < MIN_SPLIT) return;
    this.split = { slot, count: halfOf(left) };
    this.refresh();
  }

  private startDrag(press: Press): void {
    if (press.kind === 'card') {
      const left = remaining(this.draft, press.slot);
      if (left < 1) return;
      const count = this.split?.slot === press.slot ? clampSplit(this.split.count, left) : left;
      this.drag = { kind: 'new', slot: press.slot, count };
    } else {
      this.drag = { kind: 'move', id: press.id };
      this.refresh();
    }
    if (this.drag) this.arenaView.setGrid('strong');
  }

  private drop(p: Vec2): void {
    const drag = this.drag;
    this.drag = null;
    this.clearGhost();
    this.arenaView.setGrid('faint');
    if (!drag) return;
    const overBar = p.y >= this.scale.height - BOTTOM_BAR_HEIGHT;
    if (drag.kind === 'move') {
      this.draft = overBar
        ? withdrawGroup(this.draft, drag.id)
        : moveGroup(this.draft, drag.id, this.toWorld(p));
    } else if (!overBar) {
      const before = this.draft;
      this.draft = addGroup(this.draft, drag.slot, this.toWorld(p), drag.count);
      if (this.draft !== before) {
        this.hint.setVisible(false);
        sound.play('place');
      }
    }
    // Sürükleme bitince bölme paneli kapanır.
    this.split = null;
    // Geçersiz bırakmada taslak değişmez; grup eski yerinde yeniden çizilir.
    this.refresh();
  }

  private clearPress(): void {
    if (this.press?.kind === 'card') this.press.timer.remove();
    this.press = null;
  }

  // ---- Bölme ----

  private changeSplit(delta: number): void {
    if (!this.split) return;
    const left = remaining(this.draft, this.split.slot);
    this.split = { ...this.split, count: clampSplit(this.split.count + delta, left) };
    this.refresh();
  }

  private setSplitHalf(): void {
    if (!this.split) return;
    this.split = { ...this.split, count: halfOf(remaining(this.draft, this.split.slot)) };
    this.refresh();
  }

  private closeSplit(): void {
    if (!this.split) return;
    this.split = null;
    this.refresh();
  }

  private applyUndo(): void {
    if (this.locked || this.drag) return;
    this.draft = undo(this.draft);
    this.split = null;
    this.refresh();
  }

  // ---- Çizim ----

  private refresh(): void {
    this.refreshCards();
    this.refreshSplitPanel();
    this.undoButton.setEnabled(canUndo(this.draft) && !this.locked);
    this.refreshGroups();
    this.sendPlacements();
  }

  /**
   * Online'da her geçerli değişiklik sunucuya gider: süre bitince son hâli kaybolmaz.
   * Taslak yalnızca kendi yarıdaki geçerli konumları tutar.
   */
  private sendPlacements(): void {
    if (this.locked || !isOnline(getSession())) return;
    const placements = toPlacements(this.draft);
    const json = JSON.stringify(placements);
    if (json === this.lastSent) return;
    this.lastSent = json;
    currentMatch()?.sendPlacements(placements);
  }

  /** Kısa uyarı (ör. sunucu yerleşimi reddetti); oyunu durdurmaz. */
  private showNotice(text: string): void {
    this.notice.setText(text).setVisible(true);
    this.noticeTimer?.remove();
    this.noticeTimer = this.time.delayedCall(NOTICE.ms, () => this.notice.setVisible(false));
  }

  /** Antrenmanda Savaş'a geçer; online'da son yerleşim + hazır, sonra rakip beklenir. */
  private onReady(): void {
    if (this.locked) return;
    sound.play('ready');
    if (!isOnline(getSession())) {
      this.leave();
      return;
    }
    currentMatch()?.sendReady(toPlacements(this.draft));
    this.lock();
    this.hint.setText('Rakip bekleniyor…').setVisible(true);
  }

  /** Online'da süre bitti: sunucu son gönderilen yerleşimle savaşı başlatır. */
  protected override onTimeUp(): void {
    this.lock();
  }

  /** Girdiyi kapatır ve yerleşimi oturuma yazar. */
  private lock(): void {
    this.locked = true;
    this.clearPress();
    this.drag = null;
    this.clearGhost();
    this.closeSplit();
    this.readyButton.setEnabled(false);
    updateSession({ placements: toPlacements(this.draft) });
    this.refresh();
  }

  private refreshCards(): void {
    this.cards.forEach((card, slot) => {
      const left = remaining(this.draft, slot);
      const selected = this.split?.slot === slot ? this.split.count : null;
      card.count
        .setText(
          selected === null
            ? `${left} / ${this.draft.capacities[slot] ?? 0}`
            : `${selected} / ${left} sürüklenecek`,
        )
        .setFontSize(selected === null ? FontSize.small : FontSize.tiny);
      card.splitButton.setEnabled(left >= MIN_SPLIT && !this.locked);
      card.bg.setFillStyle(left > 0 ? Colors.panel : Colors.panelDisabled);
      card.bg.setAlpha(left > 0 ? 1 : CARD_EMPTY_ALPHA);
    });
  }

  private refreshSplitPanel(): void {
    if (!this.split) {
      this.splitPanel.setVisible(false);
      return;
    }
    const c = this.splitPanelCenter(this.split.slot);
    this.splitPanel.setPosition(c.x, c.y).setVisible(true);
    this.splitLabel.setText(String(this.split.count));
  }

  /** Panel kartın hemen üstünde; ekran dışına taşmaz. */
  private splitPanelCenter(slot: SlotIndex): Vec2 {
    const x = Phaser.Math.Clamp(
      this.cardCenterX(slot),
      SPLIT.width / 2 + LABEL_GAP,
      this.scale.width - SPLIT.width / 2 - LABEL_GAP,
    );
    const cardTop = CARD.y - CARD.height / 2;
    return { x, y: cardTop - SPLIT.gapAboveCard - SPLIT.height / 2 };
  }

  private inSplitPanel(p: Vec2): boolean {
    if (!this.split) return false;
    const c = this.splitPanelCenter(this.split.slot);
    return Math.abs(p.x - c.x) <= SPLIT.width / 2 && Math.abs(p.y - c.y) <= SPLIT.height / 2;
  }

  /** Yerleşmiş gruplar ve yerleşmeyenlerin varsayılan önizlemesi; derinliğe göre sıralanır. */
  private refreshGroups(): void {
    for (const obj of this.groupObjects) obj.destroy();
    this.groupObjects = [];
    const session = getSession();
    const placements = toPlacements(this.draft);
    const defaults = defaultPlacements(
      {
        squad: session.squad.map((championId) => ({ championId })),
        placements,
        team: session.team,
        arenaId: session.arenaId,
      },
      balance,
    );
    for (const d of defaults) this.addGroupView(d, d.slot, d.count, DEFAULT_ALPHA);
    for (const g of this.draft.groups) {
      const dragged = this.drag?.kind === 'move' && this.drag.id === g.id;
      this.addGroupView(g, g.slot, g.count, dragged ? DRAGGED_ALPHA : 1);
    }
    // Container çocukları depth'e göre kendiliğinden sıralanmaz.
    this.arenaView.sort('depth');
  }

  /**
   * Grup, sim'in dizilişiyle (previewFormation: groupFormation + arena kırpması) küçük askerler
   * olarak çizilir: yerleşim savaşın ilk karesiyle aynı görünür. Ad ve sayı en üstteki askerin üstünde.
   */
  private addGroupView(pos: Vec2, slot: SlotIndex, count: number, alpha: number): void {
    const session = getSession();
    const championId = session.squad[slot] ?? '';
    let top = Infinity;
    for (const p of previewFormation(pos, count, session.team, currentArena(), balance)) {
      const s = this.arenaView.toScreen(p);
      const figure = this.makeFigure(championId, s).setAlpha(alpha);
      figure.setDepth(depthFromScreenY(s.y, DepthLayer.unit));
      this.arenaView.add(figure);
      this.groupObjects.push(figure);
      top = Math.min(top, s.y);
    }
    const center = this.arenaView.toScreen(pos);
    const label = this.addText(
      center.x,
      top - LABEL_ABOVE_FEET - LABEL_GAP,
      `${championId} ${count}`,
      FontSize.tiny,
    )
      .setOrigin(0.5, 1)
      .setAlpha(Math.max(alpha, DEFAULT_ALPHA));
    label.setDepth(depthFromScreenY(top, DepthLayer.effect));
    this.arenaView.add(label);
    this.groupObjects.push(label);
  }

  /** Duran asker; sprite yoksa takım renginde küçük daire. */
  private makeFigure(championId: string, s: Vec2): Figure {
    const color = SIDE_COLORS.own.unit;
    const figure = addChampionFigure(this, championId, s.x, s.y, color);
    if (figure) return figure;
    const { rx } = groupScreenRadii(balance.battle.unitRadius, this.arenaView.iso);
    return this.add.circle(s.x, s.y, rx, color);
  }

  private clearGhost(): void {
    for (const f of this.ghost) f.destroy();
    this.ghost = [];
  }

  /** Sürüklenen grup, bırakılacağı yerde sim dizilişiyle; geçersizse kırmızı. */
  private drawGhost(p: Vec2): void {
    const drag = this.drag;
    if (!drag) return;
    const group = drag.kind === 'move' ? this.draft.groups.find((g) => g.id === drag.id) : null;
    const count = drag.kind === 'new' ? drag.count : (group?.count ?? 1);
    const slot = drag.kind === 'new' ? drag.slot : (group?.slot ?? 0);
    const championId = getSession().squad[slot] ?? '';
    const world = this.toWorld(p);
    const valid = canDropAt(this.draft, world);
    const points = previewFormation(world, count, getSession().team, currentArena(), balance);
    if (this.ghost.length !== points.length) {
      this.clearGhost();
      this.ghost = points.map(() => {
        const f = this.makeFigure(championId, { x: 0, y: 0 }).setAlpha(GHOST_ALPHA);
        this.arenaView.add(f);
        return f;
      });
    }
    points.forEach((w, i) => {
      const s = this.arenaView.toScreen(w);
      const f = this.ghost[i]!;
      f.setPosition(s.x, s.y).setDepth(depthFromScreenY(s.y, DepthLayer.effect));
      tintFigure(f, valid);
    });
    this.arenaView.sort('depth');
  }

  // ---- Yardımcılar ----

  /** Ekran pikseli → ana kameranın gördüğü arena (ekran düzlemi) noktası. */
  private toArena(p: Vec2): Vec2 {
    return screenToCamera(p, this.view, this.viewport);
  }

  /** Ekran pikseli → dünya koordinatı (kamera yakınlaşması hesaba katılır). */
  private toWorld(p: Vec2): Vec2 {
    return screenToWorld(this.toArena(p), getSession().team, currentArena(), this.arenaView.iso);
  }

  private cardCenterX(slot: SlotIndex): number {
    return CARD.left + CARD.width / 2 + slot * (CARD.width + CARD.gap);
  }

  private cardAt(p: Vec2): SlotIndex | null {
    for (let slot = 0; slot < this.cards.length; slot++) {
      const dx = Math.abs(p.x - this.cardCenterX(slot));
      const dy = Math.abs(p.y - CARD.y);
      if (dx <= CARD.width / 2 && dy <= CARD.height / 2) return slot;
    }
    return null;
  }

  /** Noktanın üstünde olduğu Böl butonunun slotu. */
  private splitButtonAt(p: Vec2): SlotIndex | null {
    for (let slot = 0; slot < this.cards.length; slot++) {
      const b = this.cards[slot]!.splitButton;
      if (Math.abs(p.x - b.x) <= b.width / 2 && Math.abs(p.y - b.y) <= b.height / 2) return slot;
    }
    return null;
  }

  /** Dokunma noktasındaki en öndeki grup (ekranda en aşağıdaki). */
  private groupAt(p: Vec2): number | null {
    let best: { id: number; y: number } | null = null;
    for (const g of this.draft.groups) {
      const s = this.arenaView.toScreen(g);
      const { rx, ry } = touchRadii(
        groupScreenRadii(groupWorldRadius(g.count, balance.battle.unitRadius), this.arenaView.iso),
        this.view.zoom,
        this.scale.displayScale.x,
      );
      const inside = ((p.x - s.x) / rx) ** 2 + ((p.y - s.y) / ry) ** 2 <= 1;
      if (inside && (!best || s.y > best.y)) best = { id: g.id, y: s.y };
    }
    return best?.id ?? null;
  }

  private addText(
    x: number,
    y: number,
    text: string,
    fontSize: string,
    color: string = TextColors.primary,
  ): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, text, { fontFamily: FONT_FAMILY, fontSize, color, align: 'center' })
      .setOrigin(0.5);
  }

  /** Hazır'a basınca veya süre bitince yerleşim kilitlenir ve oturuma yazılır. */
  protected override beforeLeave(): void {
    this.locked = true;
    this.clearPress();
    this.drag = null;
    this.clearGhost();
    updateSession({ placements: toPlacements(this.draft) });
  }
}

type Figure = Phaser.GameObjects.Container | Phaser.GameObjects.Arc;

/** Geçersiz bırakmada asker kırmızıya boyanır. */
function tintFigure(f: Figure, valid: boolean): void {
  if (f instanceof Phaser.GameObjects.Arc) {
    f.setFillStyle(valid ? Colors.dropValid : Colors.dropInvalid);
    return;
  }
  const body = f.list[0] as Phaser.GameObjects.Sprite | undefined;
  if (valid) body?.clearTint();
  else body?.setTint(Colors.dropInvalid);
}
