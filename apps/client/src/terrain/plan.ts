import type { Team, Vec2 } from '@microwars/shared';
import { createRng, type Rng } from '@microwars/sim';

/**
 * Doğal zemin planı (saf): hangi bölge hangi dokuyla dolar, süsler nereye konur. Koordinatlar
 * mantıksaldır (arena dünyası veya köy); ekrana çeviri ve çizim TerrainLayer'da. Tohum bir
 * anahtardan (arenaId) türetilir: aynı arena her oyuncuda aynı zemini verir.
 */
export type TerrainTexture = 'grass' | 'dry' | 'dirt';
export type DecorKind = 'dirt_patch' | 'tuft' | 'stone' | 'flower';

export interface TerrainFill {
  texture: TerrainTexture;
  polygon: Vec2[];
}

export interface DecorPlacement {
  kind: DecorKind;
  /** Atlas'taki çeşit sırası (çizen, çeşit sayısına göre mod alır). */
  variant: number;
  at: Vec2;
  alpha: number;
  /** Atlas ölçeğine ek çarpan. */
  scale: number;
}

export interface TerrainPlan {
  /** Sırayla çizilir; sonraki öncekinin üstüne. */
  fills: TerrainFill[];
  decor: DecorPlacement[];
}

/** Görsel değerler (oyun değeri değil). */
export const TERRAIN = {
  /** Bölge sınırının düzensizliği (mantıksal birim) ve nokta aralığı. */
  edgeAmplitude: 0.6,
  edgeStep: 0.5,
  /** Sınır örtüsü: aralık, sapma, soluklık, ölçek. */
  coverStep: 2.4,
  coverJitter: 0.6,
  patch: { alpha: 0.55, scale: [0.45, 0.65] },
  tuft: { alpha: 0.7, scale: [0.8, 1.1] },
  /** Seyrek süsler: alan başına sayı ve soluklık. */
  scatterPerArea: 1 / 45,
  scatter: { alpha: [0.4, 0.65], scale: [0.7, 1] },
  scatterKinds: ['stone', 'flower', 'tuft'] as const,
  /** Köyde yapı tabanına bu kadar yaklaşan süs konmaz. */
  structureMargin: 0.6,
  variants: 8,
} as const;

/** Anahtar → 32 bit tohum (FNV-1a). */
export function seedFrom(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

const between = (rng: Rng, [a, b]: readonly [number, number]) => a + (b - a) * rng.next();

/**
 * Düzensiz sınır: from → to doğrultusunda edgeStep aralıklı noktalar, doğrultuya dik yönde
 * en fazla edgeAmplitude sapar (rastgele sapmalar iki kez yumuşatılır: testere dişi olmasın).
 * Uç noktalar sapmaz (kenarlarla düzgün birleşsin).
 */
export function jaggedEdge(from: Vec2, to: Vec2, rng: Rng): Vec2[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.round(len / TERRAIN.edgeStep));
  const nx = -dy / len;
  const ny = dx / len;
  let offsets = Array.from(
    { length: steps + 1 },
    () => (rng.next() * 2 - 1) * TERRAIN.edgeAmplitude,
  );
  for (let pass = 0; pass < 2; pass++) {
    offsets = offsets.map((o, i) => {
      const prev = offsets[i - 1] ?? o;
      const next = offsets[i + 1] ?? o;
      return (prev + 2 * o + next) / 4;
    });
  }
  return offsets.map((o, i) => {
    const t = i / steps;
    const off = i === 0 || i === steps ? 0 : o;
    return { x: from.x + dx * t + nx * off, y: from.y + dy * t + ny * off };
  });
}

/** Sınır boyunca dirt_patch ve tuft: düz çizgi görünmesin. */
function coverEdge(edge: readonly Vec2[], rng: Rng, out: DecorPlacement[]): void {
  const first = edge[0]!;
  const last = edge[edge.length - 1]!;
  const len = Math.hypot(last.x - first.x, last.y - first.y);
  const count = Math.max(1, Math.floor(len / TERRAIN.coverStep));
  for (let i = 0; i <= count; i++) {
    const p = edge[Math.round((i / count) * (edge.length - 1))]!;
    const jitter = () => (rng.next() * 2 - 1) * TERRAIN.coverJitter;
    out.push({
      kind: 'dirt_patch',
      variant: rng.int(0, TERRAIN.variants - 1),
      at: { x: p.x + jitter(), y: p.y + jitter() },
      alpha: TERRAIN.patch.alpha,
      scale: between(rng, TERRAIN.patch.scale),
    });
    out.push({
      kind: 'tuft',
      variant: rng.int(0, TERRAIN.variants - 1),
      at: { x: p.x + jitter(), y: p.y + jitter() },
      alpha: TERRAIN.tuft.alpha,
      scale: between(rng, TERRAIN.tuft.scale),
    });
  }
}

/** Alana seyrek süs; blocked true dönen noktalar atlanır. */
function scatter(
  width: number,
  height: number,
  rng: Rng,
  out: DecorPlacement[],
  blocked: (p: Vec2) => boolean = () => false,
): void {
  const count = Math.round(width * height * TERRAIN.scatterPerArea);
  for (let i = 0; i < count; i++) {
    const at = { x: rng.next() * width, y: rng.next() * height };
    const kind = TERRAIN.scatterKinds[rng.int(0, TERRAIN.scatterKinds.length - 1)]!;
    const variant = rng.int(0, TERRAIN.variants - 1);
    const alpha = between(rng, TERRAIN.scatter.alpha);
    const scale = between(rng, TERRAIN.scatter.scale);
    if (!blocked(at)) out.push({ kind, variant, at, alpha, scale });
  }
}

export interface ArenaTerrainInput {
  width: number;
  height: number;
  neutralDepth: number;
}

/**
 * Arena: bakan oyuncunun kendi yarısı grass, rakibinki dry, orta bant dirt. Dünya koordinatında
 * kurulur (süsler iki oyuncuda aynı yerde); takım 0'ın yarısı alttadır (y büyük).
 */
export function arenaTerrainPlan(arena: ArenaTerrainInput, team: Team, key: string): TerrainPlan {
  const rng = createRng(seedFrom(key));
  const { width: w, height: h, neutralDepth: n } = arena;
  const top = jaggedEdge({ x: 0, y: (h - n) / 2 }, { x: w, y: (h - n) / 2 }, rng);
  const bottom = jaggedEdge({ x: 0, y: (h + n) / 2 }, { x: w, y: (h + n) / 2 }, rng);
  const own: TerrainTexture = 'grass';
  const enemy: TerrainTexture = 'dry';
  const below = (edge: Vec2[]) => [...edge, { x: w, y: h }, { x: 0, y: h }];
  const decor: DecorPlacement[] = [];
  scatter(w, h, rng, decor);
  coverEdge(top, rng, decor);
  coverEdge(bottom, rng, decor);
  return {
    fills: [
      { texture: team === 0 ? enemy : own, polygon: rect(w, h) },
      { texture: 'dirt', polygon: below(top) },
      { texture: team === 0 ? own : enemy, polygon: below(bottom) },
    ],
    decor,
  };
}

export interface VillageTerrainInput {
  width: number;
  height: number;
  lane: { minX: number; maxX: number };
  /** Yapı tabanları (merkez + boyut, köy birimi). */
  footprints: readonly { x: number; y: number; w: number; h: number }[];
}

/** Köy: grass, giriş şeridi (x minX..maxX) dirt; süsler yapıların altına gelmez. */
export function villageTerrainPlan(village: VillageTerrainInput, key: string): TerrainPlan {
  const rng = createRng(seedFrom(key));
  const { width: w, height: h, lane } = village;
  const right = jaggedEdge({ x: lane.maxX, y: 0 }, { x: lane.maxX, y: h }, rng);
  const left =
    lane.minX > 0
      ? jaggedEdge({ x: lane.minX, y: h }, { x: lane.minX, y: 0 }, rng)
      : [
          { x: 0, y: h },
          { x: 0, y: 0 },
        ];
  const m = TERRAIN.structureMargin;
  const underStructure = (p: Vec2) =>
    village.footprints.some(
      (f) => Math.abs(p.x - f.x) <= f.w / 2 + m && Math.abs(p.y - f.y) <= f.h / 2 + m,
    );
  const decor: DecorPlacement[] = [];
  scatter(w, h, rng, decor, underStructure);
  const covers: DecorPlacement[] = [];
  coverEdge(right, rng, covers);
  if (lane.minX > 0) coverEdge(left, rng, covers);
  decor.push(...covers.filter((d) => !underStructure(d.at)));
  return {
    fills: [
      { texture: 'grass', polygon: rect(w, h) },
      { texture: 'dirt', polygon: [...right, ...left] },
    ],
    decor,
  };
}

function rect(w: number, h: number): Vec2[] {
  return [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
}
