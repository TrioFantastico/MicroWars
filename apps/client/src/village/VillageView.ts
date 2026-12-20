import Phaser from 'phaser';
import type { FrameStructure, VillageLayout, VillageStructure, Vec2 } from '@microwars/shared';
import { depthFromScreenY, DepthLayer } from '../iso/depth';
import type { IsoConfig, ScreenBox } from '../iso/projection';
import { villageTerrainPlan } from '../terrain/plan';
import { drawTerrain } from '../terrain/TerrainLayer';
import { Colors, mixColor } from '../ui/theme';
import { screenToVillage, villageIso, villageToScreen } from './projection';
import { structureSizeOf, StructureView } from './StructureView';

/** Görsel oranlar (oyun değeri değil). */
const LANE_TINT = 0.35;
const LANE_HIGHLIGHT_ALPHA = 0.35;
const TILE_LINE_ALPHA = 0.25;
const GRID_ALPHA = 0.15;
const TERRAIN_KEY = 'terrain:village-ground';
/** Köy süslerinin tohum anahtarı (köyün kimliği yok; herkeste aynı). */
const TERRAIN_SEED_KEY = 'village';

/** Giriş şeridi (köy x aralığı), balance.village.entryLane. */
export interface EntryLane {
  minX: number;
  maxX: number;
}

/**
 * Döndürülmüş izometrik köy (Baskın ve Köy ekranı ortak): doğal zemin (çim, giriş şeridi toprak;
 * dokular yoksa karo zemin), sürüklerken parlayan giriş şeridi (sol altta), yapılar. Zemin tek kapsayıcıda; yapılar sahnede ayrı nesneler, birimlerle
 * ekranY'ye göre birlikte sıralansın diye.
 */
export class VillageView {
  readonly iso: IsoConfig;
  readonly ground: Phaser.GameObjects.Container;
  private readonly laneHighlight: Phaser.GameObjects.Graphics;
  private readonly grid: Phaser.GameObjects.Graphics;
  private readonly structures = new Map<string, StructureView>();
  /** Doğal zemin görüntüsü; dokular yoksa null (karo zemin). */
  private terrain: Phaser.GameObjects.Image | null;

  constructor(
    private readonly scene: Phaser.Scene,
    readonly village: VillageLayout,
    readonly lane: EntryLane,
    /** Köyün oturduğu ekran kutusu; verilmezse ARENA_BOX (Baskın). */
    box?: ScreenBox,
  ) {
    this.iso = villageIso(village, box);
    const terrain = this.drawTerrain(village.structures);
    this.terrain = terrain;
    const tiles = terrain ?? scene.add.graphics();
    this.laneHighlight = scene.add.graphics().setVisible(false);
    this.grid = scene.add.graphics().setVisible(false).setAlpha(GRID_ALPHA);
    this.drawGrid();
    this.ground = scene.add
      .container(0, 0, [tiles, this.grid, this.laneHighlight])
      .setDepth(depthFromScreenY(0, DepthLayer.ground));
    if (!terrain) this.drawTiles(tiles as Phaser.GameObjects.Graphics);
    this.drawLane(this.laneHighlight, Colors.entryLane, LANE_HIGHLIGHT_ALPHA);
    for (const s of village.structures) {
      this.structures.set(s.id, new StructureView(scene, s.id, s.type, s, village, this.iso));
    }
  }

  toScreen(p: Vec2): Vec2 {
    return villageToScreen(p, this.village, this.iso);
  }

  toVillage(s: Vec2): Vec2 {
    return screenToVillage(s, this.village, this.iso);
  }

  structure(id: string): StructureView | undefined {
    return this.structures.get(id);
  }

  /** Köy ekranı: yapıyı yeni merkeze (köy birimi) taşır. */
  moveStructure(id: string, center: Vec2): void {
    this.structures.get(id)?.moveTo(this.toScreen(center));
  }

  /**
   * Köy ekranı: zemini yapıların güncel tabanlarına göre yeniden çizer (süsler yapı altına
   * gelmez, taşınan yapının eski yerinde boşluk kalmaz). Süslerin yeri tohumdan; yalnız taban
   * altındakiler değişir. Karo zeminde (doku yok) bir şey yapmaz.
   */
  redrawTerrain(structures: readonly VillageStructure[]): void {
    if (!this.terrain) return;
    // Eski görüntü, dokusu silinmeden önce kaldırılır (drawTerrain aynı anahtarı yeniden kurar).
    this.terrain.destroy();
    this.terrain = this.drawTerrain(structures);
    if (this.terrain) this.ground.addAt(this.terrain, 0);
  }

  /** Karo ızgarası (Köy ekranında yerleştirirken); varsayılan kapalı. */
  showGrid(on: boolean): void {
    this.grid.setVisible(on);
  }

  /** Sürükleme sırasında şerit parlar. */
  setLaneHighlight(on: boolean): void {
    this.laneHighlight.setVisible(on);
  }

  /** Karedeki yapı durumları. */
  update(frame: readonly FrameStructure[], now: number): void {
    for (const s of frame) this.structures.get(s.id)?.update(s, now);
  }

  /** Kamera yok sayma listesi gibi işler için tüm nesneler. */
  get objects(): Phaser.GameObjects.GameObject[] {
    return [this.ground, ...[...this.structures.values()].map((v) => v.container)];
  }

  private drawTerrain(structures: readonly VillageStructure[]): Phaser.GameObjects.Image | null {
    return drawTerrain(
      this.scene,
      TERRAIN_KEY,
      villageTerrainPlan(
        {
          width: this.village.width,
          height: this.village.height,
          lane: this.lane,
          footprints: structures.map((s) => ({ x: s.x, y: s.y, ...structureSizeOf(s.type) })),
        },
        TERRAIN_SEED_KEY,
      ),
      (p) => this.toScreen(p),
      this.iso,
    );
  }

  private drawGrid(): void {
    const { width, height } = this.village;
    const g = this.grid;
    g.lineStyle(1, Colors.accent, 1);
    const line = (a: Vec2, b: Vec2) => {
      const s = this.toScreen(a);
      const e = this.toScreen(b);
      g.lineBetween(s.x, s.y, e.x, e.y);
    };
    for (let x = 0; x <= width; x++) line({ x, y: 0 }, { x, y: height });
    for (let y = 0; y <= height; y++) line({ x: 0, y }, { x: width, y });
  }

  private inLane(i: number): boolean {
    return i + 0.5 >= this.lane.minX && i + 0.5 <= this.lane.maxX;
  }

  private tile(g: Phaser.GameObjects.Graphics, i: number, j: number): void {
    const corners = [
      this.toScreen({ x: i, y: j }),
      this.toScreen({ x: i + 1, y: j }),
      this.toScreen({ x: i + 1, y: j + 1 }),
      this.toScreen({ x: i, y: j + 1 }),
    ];
    g.beginPath();
    corners.forEach((c, k) => (k === 0 ? g.moveTo(c.x, c.y) : g.lineTo(c.x, c.y)));
    g.closePath();
    g.fillPath();
    g.strokePath();
  }

  private drawTiles(g: Phaser.GameObjects.Graphics): void {
    const { width, height } = this.village;
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const base = (i + j) % 2 === 0 ? Colors.groundA : Colors.groundB;
        g.fillStyle(this.inLane(i) ? mixColor(base, Colors.entryLane, LANE_TINT) : base, 1);
        g.lineStyle(1, Colors.tileLine, TILE_LINE_ALPHA);
        this.tile(g, i, j);
      }
    }
  }

  private drawLane(g: Phaser.GameObjects.Graphics, color: number, alpha: number): void {
    g.fillStyle(color, alpha);
    g.lineStyle(2, color, 1);
    const { height } = this.village;
    const corners = [
      { x: this.lane.minX, y: 0 },
      { x: this.lane.maxX, y: 0 },
      { x: this.lane.maxX, y: height },
      { x: this.lane.minX, y: height },
    ].map((p) => this.toScreen(p));
    g.beginPath();
    corners.forEach((c, k) => (k === 0 ? g.moveTo(c.x, c.y) : g.lineTo(c.x, c.y)));
    g.closePath();
    g.fillPath();
    g.strokePath();
  }
}
