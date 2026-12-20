import type { Vec2 } from '@microwars/shared';
import type { Side } from '../ui/side';

/** Ekrana göre 8 yön (G = aşağı, D = sağ, K = yukarı, B = sol). */
export type Facing = 'G' | 'GD' | 'D' | 'KD' | 'K' | 'KB' | 'B' | 'GB';

/** Atlasta çizili 5 yön; kalan 3 yön aynalanır (assets/CODEX_TASK.md). */
export type DrawnDirection = 'G' | 'GD' | 'D' | 'KD' | 'K';
export const DRAWN_DIRECTIONS: readonly DrawnDirection[] = ['G', 'GD', 'D', 'KD', 'K'];

/** Açı dilimi sırası: 0 = sağ (D), saat yönünde 45°'lik adımlar (ekran y aşağı). */
const SECTORS: readonly Facing[] = ['D', 'GD', 'G', 'GB', 'B', 'KB', 'K', 'KD'];
const SECTOR_RAD = Math.PI / 4;

/** Ekranda bu kadar px'ten kısa hareket yön değiştirmez (titreme olmasın; görsel). */
export const FACING_MIN_MOVE_PX = 2;
/** Dilim sınırında önceki yön bu kadar fazladan korunur (radyan; görsel). */
export const FACING_HYSTERESIS_RAD = (8 * Math.PI) / 180;

/** Başlangıçta kendi birimler KD'ye, rakip GB'ye bakar. */
export const INITIAL_FACING: Record<Side, Facing> = { own: 'KD', enemy: 'GB' };

const MIRROR: Record<Facing, { dir: DrawnDirection; flipX: boolean }> = {
  G: { dir: 'G', flipX: false },
  GD: { dir: 'GD', flipX: false },
  D: { dir: 'D', flipX: false },
  KD: { dir: 'KD', flipX: false },
  K: { dir: 'K', flipX: false },
  GB: { dir: 'GD', flipX: true },
  B: { dir: 'D', flipX: true },
  KB: { dir: 'KD', flipX: true },
};

/** Çizilecek atlas yönü ve aynalama. */
export function drawnFacing(facing: Facing): { dir: DrawnDirection; flipX: boolean } {
  return MIRROR[facing];
}

function angleDiff(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

/** Ekran hareketinden yön; önceki yön verilirse sınırda o korunur. */
export function facingFromDelta(dx: number, dy: number, previous?: Facing): Facing {
  const angle = Math.atan2(dy, dx);
  if (previous) {
    const center = SECTORS.indexOf(previous) * SECTOR_RAD;
    if (angleDiff(angle, center) <= SECTOR_RAD / 2 + FACING_HYSTERESIS_RAD) return previous;
  }
  const index = (Math.round(angle / SECTOR_RAD) + SECTORS.length) % SECTORS.length;
  return SECTORS[index]!;
}

/** Yön izleyici durumu: yön ve son yönün ölçüldüğü ekran noktası. */
export interface FacingState {
  facing: Facing;
  anchor: Vec2 | null;
}

export function createFacing(initial: Facing): FacingState {
  return { facing: initial, anchor: null };
}

/**
 * Yalnızca yürürken ekrandaki hareketten yön alınır; durunca ve saldırırken son yön kalır.
 * Hareket çapa noktasından ölçülür: küçük adımlar birikir, eşik aşılınca yön güncellenir.
 */
export function trackFacing(
  state: FacingState,
  screen: Vec2,
  moving: boolean,
  minMove: number = FACING_MIN_MOVE_PX,
): FacingState {
  if (!moving || state.anchor === null) return { facing: state.facing, anchor: screen };
  const dx = screen.x - state.anchor.x;
  const dy = screen.y - state.anchor.y;
  if (Math.hypot(dx, dy) < minMove) return state;
  return { facing: facingFromDelta(dx, dy, state.facing), anchor: screen };
}
