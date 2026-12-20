import Phaser from 'phaser';
import type { Team, Vec2 } from '@microwars/shared';
import { arenaTerrainPlan } from '../terrain/plan';
import { drawTerrain } from '../terrain/TerrainLayer';
import { SIDE_COLORS } from '../ui/side';
import { Colors, mixColor } from '../ui/theme';
import { depthFromScreenY, DepthLayer } from './depth';
import { isoForArena, worldToScreen, type IsoConfig } from './projection';
import { zoneOf, type ArenaZones, type Zone } from './zones';

/** Görsel oranlar (oyun değeri değil). */
const OWN_TINT = 0.22;
const ENEMY_TINT = 0.4;
const NEUTRAL_TINT = 0.6;
const ENEMY_DARKEN = 0.35;
const TILE_LINE_ALPHA = 0.25;
/** Kendi yarı ızgarası: kapalı, çok soluk (yerleşim), sürüklerken biraz belirgin. */
const GRID_ALPHA = { off: 0, faint: 0.16, strong: 0.35 } as const;
export type GridMode = keyof typeof GRID_ALPHA;

const TERRAIN_KEY = 'terrain:arena-ground';

/**
 * İzometrik arena zemini (Tanıtım, Yerleşim ve Savaş ortak): doğal zemin, kendi yarı çim,
 * rakip yarı kuru ot, ortada toprak bant (bakış açısına göre); sınırlar düzensiz, süslerle örtülü.
 * Sahne açılışında bir kez tek dokuya çizilir. Dokular yoksa eski karo zemin.
 */
export class ArenaView extends Phaser.GameObjects.Container {
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly grid: Phaser.GameObjects.Graphics;
  /** Arena ölçüsünden hesaplanan izdüşüm; birim ve grup boyutları da bunu kullanır. */
  readonly iso: IsoConfig;

  constructor(
    scene: Phaser.Scene,
    readonly arena: ArenaZones,
    readonly team: Team,
    arenaId: string,
  ) {
    super(scene, 0, 0);
    this.iso = isoForArena(arena);
    this.ground = scene.add.graphics();
    const terrain = drawTerrain(
      scene,
      TERRAIN_KEY,
      arenaTerrainPlan(arena, team, arenaId),
      (p) => this.toScreen(p),
      this.iso,
    );
    this.add(terrain ?? this.ground);
    if (terrain) this.ground.destroy();
    else this.draw();
    // Zeminin hemen üstünde (konteyner sort('depth') ile birimlerin altında kalır).
    this.grid = scene.add.graphics().setDepth(1).setVisible(false);
    this.add(this.grid);
    this.drawGrid();
    this.setDepth(depthFromScreenY(0, DepthLayer.ground));
    scene.add.existing(this);
  }

  /** Mantıksal nokta → ekran (bu oyuncunun bakışıyla). */
  toScreen(p: Vec2): Vec2 {
    return worldToScreen(p, this.team, this.arena, this.iso);
  }

  /** Bölgenin ekrandaki orta noktası (kamera odakları için). */
  zoneCenter(zone: Zone): Vec2 {
    const { width, height, neutralDepth } = this.arena;
    const halfDepth = (height - neutralDepth) / 2;
    const bottomY = height - halfDepth / 2;
    const topY = halfDepth / 2;
    const ownY = this.team === 0 ? bottomY : topY;
    const enemyY = this.team === 0 ? topY : bottomY;
    const y = zone === 'own' ? ownY : zone === 'enemy' ? enemyY : height / 2;
    return this.toScreen({ x: width / 2, y });
  }

  /** Izgara yalnızca kendi yarıda; varsayılan kapalı (savaşta yok). */
  setGrid(mode: GridMode): void {
    this.grid.setVisible(mode !== 'off').setAlpha(GRID_ALPHA[mode]);
  }

  /** Kendi yarının karo çizgileri, bir kez çizilir; görünürlük setGrid ile. */
  private drawGrid(): void {
    const { width, height, neutralDepth } = this.arena;
    const [y0, y1] =
      this.team === 0 ? [(height + neutralDepth) / 2, height] : [0, (height - neutralDepth) / 2];
    const g = this.grid;
    g.lineStyle(1, Colors.accent, 1);
    const line = (a: Vec2, b: Vec2) => {
      const s = this.toScreen(a);
      const e = this.toScreen(b);
      g.lineBetween(s.x, s.y, e.x, e.y);
    };
    for (let x = 0; x <= width; x++) line({ x, y: y0 }, { x, y: y1 });
    for (let y = Math.ceil(y0); y <= Math.floor(y1); y++) line({ x: 0, y }, { x: width, y });
  }

  private draw(): void {
    const { width, height } = this.arena;
    const g = this.ground;
    g.clear();
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const corners = [
          this.toScreen({ x: i, y: j }),
          this.toScreen({ x: i + 1, y: j }),
          this.toScreen({ x: i + 1, y: j + 1 }),
          this.toScreen({ x: i, y: j + 1 }),
        ];
        g.fillStyle(this.tileColor(i, j), 1);
        g.lineStyle(1, Colors.tileLine, TILE_LINE_ALPHA);
        g.beginPath();
        corners.forEach((c, k) => (k === 0 ? g.moveTo(c.x, c.y) : g.lineTo(c.x, c.y)));
        g.closePath();
        g.fillPath();
        g.strokePath();
      }
    }
  }

  private tileColor(i: number, j: number): number {
    const base = (i + j) % 2 === 0 ? Colors.groundA : Colors.groundB;
    switch (zoneOf(j + 0.5, this.team, this.arena)) {
      case 'own':
        return mixColor(base, SIDE_COLORS.own.ground, OWN_TINT);
      case 'enemy':
        return mixColor(
          mixColor(base, Colors.enemyGround, ENEMY_DARKEN),
          SIDE_COLORS.enemy.ground,
          ENEMY_TINT,
        );
      case 'neutral':
        return mixColor(base, Colors.neutralBand, NEUTRAL_TINT);
    }
  }
}
