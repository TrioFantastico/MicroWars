import Phaser from 'phaser';
import { balance } from '@microwars/shared';
import { SceneKey } from '../flow/session';
import { focusView, type Viewport } from '../iso/camera';
import { ARENA_BOX } from '../iso/projection';
import { getDeviceId } from '../net/device';
import { serverEndpoints } from '../net/serverUrl';
import { Button } from '../ui/Button';
import { addLabel, addTitle } from '../ui/text';
import { Colors, TextColors } from '../ui/theme';
import { VillageView } from '../village/VillageView';
import { fetchVillageScreen, type VillageScreenData } from './api';

/** Görsel sabitler (oyun değeri değil). */
const TOP_BAR_HEIGHT = 64;
const TOP_BAR_Y = TOP_BAR_HEIGHT / 2;
const BAR_ALPHA = 0.85;
const BOTTOM_MARGIN = 24;
const MENU_BUTTON = { x: 80, width: 140 } as const;
const RESOURCES_RIGHT_MARGIN = 24;
/** Sağdaki yapı paneli (px). */
const PANEL = { width: 260, padding: 24, titleDy: 40, hintDy: 80 } as const;
/** Köy zoom 1'den büyütülmez (ARENA_BOX zaten ekrana göre ölçülü). */
const MAX_ZOOM = 1;
const MESSAGE_Y = 300;
const ERROR_BUTTON_Y = 420;
const UNREACHABLE_TEXT = 'Sunucuya bağlanılamadı';

/** Kök .env VITE_SERVER_URL; yoksa yerel geliştirme sunucusu (OnlineMatch ile aynı varsayılan). */
const SERVER_URL: string = import.meta.env.VITE_SERVER_URL ?? 'ws://localhost:2567';

/**
 * Köy ekranı (salt okunur iskelet): oyuncunun köyü ortada, üst şeritte altın/odun, sağda yapı
 * paneli yer tutucusu. Köy ana kamerada; UI ayrı kamerada (PhaseScene kalıbı).
 */
export class VillageScene extends Phaser.Scene {
  private ui!: Phaser.GameObjects.Container;
  private uiCamera!: Phaser.Cameras.Scene2D.Camera;
  private status?: Phaser.GameObjects.Text;
  private alive = false;

  constructor() {
    super(SceneKey.Village);
  }

  create(): void {
    this.alive = true;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.alive = false;
    });
    const { width, height } = this.scale;

    this.ui = this.add.container(0, 0);
    this.ui.add([
      this.add.rectangle(0, 0, width, TOP_BAR_HEIGHT, Colors.background, BAR_ALPHA).setOrigin(0),
      addTitle(this, 'Köyüm', TOP_BAR_Y),
      new Button(this, MENU_BUTTON.x, TOP_BAR_Y, 'Menü', () => this.scene.start(SceneKey.Menu), {
        width: MENU_BUTTON.width,
      }),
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

  private showVillage({ player, village }: VillageScreenData): void {
    this.status?.destroy();
    const { width, height } = this.scale;

    const view = new VillageView(this, village, balance.village.entryLane);
    this.uiCamera.ignore(view.objects);
    this.fitVillage();

    const panelX = width - PANEL.width;
    this.ui.add([
      addLabel(
        this,
        width - RESOURCES_RIGHT_MARGIN,
        TOP_BAR_Y,
        `Altın: ${player.gold}   Odun: ${player.wood}`,
        TextColors.primary,
      ).setOrigin(1, 0.5),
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
      addLabel(
        this,
        panelX + PANEL.width / 2,
        TOP_BAR_HEIGHT + PANEL.titleDy,
        'Yapılar',
        TextColors.primary,
      ),
      addLabel(this, panelX + PANEL.width / 2, TOP_BAR_HEIGHT + PANEL.hintDy, 'Yakında'),
    ]);
  }

  /** Köy kutusu üst şerit ile yapı paneli arasındaki alana sığar ve ortalanır. */
  private fitVillage(): void {
    const { width, height } = this.scale;
    const viewport: Viewport = {
      width: width - PANEL.width,
      height,
      topBar: TOP_BAR_HEIGHT,
      bottomBar: BOTTOM_MARGIN,
    };
    const bounds = {
      left: ARENA_BOX.left,
      right: ARENA_BOX.left + ARENA_BOX.width,
      top: ARENA_BOX.top,
      bottom: ARENA_BOX.top + ARENA_BOX.height,
    };
    const view = focusView(bounds, viewport, MAX_ZOOM);
    // focusView kutuyu daraltılmış alanın ortasına değil kameranın ortasına koyar; panel kadar kaydır.
    this.cameras.main
      .setZoom(view.zoom)
      .centerOn(view.centerX + PANEL.width / 2 / view.zoom, view.centerY);
  }

  private showUnreachable(): void {
    const { width } = this.scale;
    this.status?.setText(UNREACHABLE_TEXT).setColor(TextColors.warning);
    this.ui.add(
      new Button(this, width / 2, ERROR_BUTTON_Y, 'Menü', () => this.scene.start(SceneKey.Menu)),
    );
  }
}
