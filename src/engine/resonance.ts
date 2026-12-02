import {
  cellKey,
  DIR_DELTA,
  isInBounds,
  type Coord,
  type Dir,
  type PlacedFixedCell,
  type PlacedPiece,
} from './types';

export interface ResonanceGridView {
  readonly cols: number;
  readonly rows: number;
  readonly fixedCells: ReadonlyMap<string, PlacedFixedCell>;
  readonly pieces: ReadonlyMap<string, PlacedPiece>;
}

export type ResonanceCheckResult =
  | { readonly valid: false }
  | {
      readonly valid: true;
      readonly gapCoord: Coord;
      readonly barrierCoord: Coord;
      readonly orientation: 'h' | 'v';
    };

/**
 * Resonance plates must be oriented perpendicular to the incoming beam:
 * - `res_v` (vertical plate `|`) responds to horizontal beams ('E' | 'W')
 * - `res_h` (horizontal plate `-`) responds to vertical beams ('N' | 'S')
 */
export function isResonancePerpendicular(
  dir: Dir,
  plateKind: 'res_v' | 'res_h',
): boolean {
  if (plateKind === 'res_v') {
    return dir === 'E' || dir === 'W';
  }
  return dir === 'N' || dir === 'S';
}

/**
 * Prototype resonance rule:
 * 1. Plate is perpendicular to propagation direction.
 * 2. Exactly 1 empty tile (no wall, thick_barrier, fixed structure, or piece)
 *    lies between the plate and the thick barrier.
 * 3. The tile 2 steps ahead is a `thick_barrier`.
 *
 * When satisfied, the wave tunnels 100% (preserving amplitude, phase, and tag)
 * to the thick barrier tile in 1 tick, generating a standing wave in the 1-tile gap.
 * Otherwise, the wave is blocked.
 */
export function checkResonance(
  grid: ResonanceGridView,
  x: number,
  y: number,
  dir: Dir,
  plateKind: 'res_v' | 'res_h',
): ResonanceCheckResult {
  if (!isResonancePerpendicular(dir, plateKind)) {
    return { valid: false };
  }

  const delta = DIR_DELTA[dir];
  const gapX = x + delta.x;
  const gapY = y + delta.y;
  const barrierX = x + delta.x * 2;
  const barrierY = y + delta.y * 2;

  if (
    !isInBounds(gapX, gapY, grid.cols, grid.rows) ||
    !isInBounds(barrierX, barrierY, grid.cols, grid.rows)
  ) {
    return { valid: false };
  }

  const gapKey = cellKey(gapX, gapY);
  if (grid.fixedCells.has(gapKey) || grid.pieces.has(gapKey)) {
    return { valid: false };
  }

  const barrierCell = grid.fixedCells.get(cellKey(barrierX, barrierY));
  if (!barrierCell || barrierCell.kind !== 'thick_barrier') {
    return { valid: false };
  }

  return {
    valid: true,
    gapCoord: { x: gapX, y: gapY },
    barrierCoord: { x: barrierX, y: barrierY },
    orientation: plateKind === 'res_v' ? 'h' : 'v',
  };
}
