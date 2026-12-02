import {
  DEFAULT_ENERGY,
  ENERGY_WAVENUMBER,
  FLOAT_EPS,
  MAX_CAVITY_LENGTH,
  type EnergyLevel,
} from './constants';
import {
  cellKey,
  DIR_DELTA,
  isInBounds,
  type Coord,
  type Dir,
  type PlacedFixedCell,
  type PlacedPiece,
} from './types';

export type BarrierTier = 'standard' | 'high';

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
      readonly cavityLength: number;
      readonly cavityCoords: readonly Coord[];
      readonly barrierCoord: Coord;
      readonly orientation: 'h' | 'v';
      readonly singlePassPhaseDelta: number;
      readonly roundTripPhase: number;
    };

/**
 * Returns the potential barrier tier ('standard' | 'high') if cell (x, y) presents
 * a barrier face perpendicular to propagation direction `dir`; otherwise returns null.
 *
 * - Block barriers (`barrier` / `high_barrier`) are perpendicular to all 4 directions.
 * - Plate barriers (`barrier_plate_v` `|` / `barrier_plate_h` `-`) only intercept beams
 *   perpendicular to the plate face (E/W for `_v`, N/S for `_h`).
 */
export function getPerpendicularBarrierTier(
  grid: ResonanceGridView,
  x: number,
  y: number,
  dir: Dir,
): BarrierTier | null {
  const key = cellKey(x, y);
  const fixed = grid.fixedCells.get(key);
  if (fixed) {
    if (fixed.kind === 'barrier') {
      return 'standard';
    }
    if (fixed.kind === 'high_barrier') {
      return 'high';
    }
  }

  const piece = grid.pieces.get(key);
  if (piece) {
    if (piece.kind === 'barrier_plate_v' && (dir === 'E' || dir === 'W')) {
      return 'standard';
    }
    if (piece.kind === 'barrier_plate_h' && (dir === 'N' || dir === 'S')) {
      return 'standard';
    }
  }

  return null;
}

/**
 * Fabry-Pérot double-barrier round-trip phase:
 *   Φ = 2 * k_E * L + 2 * ΣΔφ_cavity + π
 */
export function computeRoundTripPhase(
  energy: EnergyLevel,
  cavityLength: number,
  cavitySinglePassPhase: number,
): number {
  const k = ENERGY_WAVENUMBER[energy];
  return 2 * k * cavityLength + 2 * cavitySinglePassPhase + Math.PI;
}

/**
 * Resonance condition: Φ ≡ 0 (mod 2π), tested via |sin(Φ / 2)| < FLOAT_EPS.
 */
export function isResonantPhase(roundTripPhase: number): boolean {
  return Math.abs(Math.sin(roundTripPhase * 0.5)) < FLOAT_EPS;
}

/**
 * Unified v2 double-barrier resonance check:
 * Starting from a perpendicular barrier at (x, y) looking along `dir`:
 * 1. Scans up to L ∈ {1, 2, 3} cavity cells ahead until reaching the nearest
 *    perpendicular second barrier (`barrier`, `high_barrier`, or `barrier_plate_*`).
 * 2. Cavity cells may be empty or contain phase shifters (`phase_pi`: +π single-pass,
 *    `phase_half_pi`: +π/2 single-pass). Any wall, fixed structure, or other piece
 *    obstructs the cavity and breaks resonance.
 * 3. Evaluates Φ = 2 * k_E * L + 2 * ΣΔφ_cavity + π (mod 2π).
 *    When Φ ≡ 0 (mod 2π), returns valid resonance spanning all L cavity cells.
 */
export function checkResonance(
  grid: ResonanceGridView,
  x: number,
  y: number,
  dir: Dir,
  energy: EnergyLevel = DEFAULT_ENERGY,
): ResonanceCheckResult {
  if (getPerpendicularBarrierTier(grid, x, y, dir) === null) {
    return { valid: false };
  }

  const delta = DIR_DELTA[dir];
  const cavityCoords: Coord[] = [];
  let singlePassPhaseDelta = 0;

  for (let step = 1; step <= MAX_CAVITY_LENGTH + 1; step++) {
    const cx = x + delta.x * step;
    const cy = y + delta.y * step;
    if (!isInBounds(cx, cy, grid.cols, grid.rows)) {
      return { valid: false };
    }

    const secondBarrier = getPerpendicularBarrierTier(grid, cx, cy, dir);
    if (secondBarrier !== null) {
      const cavityLength = step - 1;
      if (cavityLength < 1 || cavityLength > MAX_CAVITY_LENGTH) {
        return { valid: false };
      }
      const roundTripPhase = computeRoundTripPhase(
        energy,
        cavityLength,
        singlePassPhaseDelta,
      );
      if (!isResonantPhase(roundTripPhase)) {
        return { valid: false };
      }
      return {
        valid: true,
        cavityLength,
        cavityCoords,
        barrierCoord: { x: cx, y: cy },
        orientation: dir === 'E' || dir === 'W' ? 'h' : 'v',
        singlePassPhaseDelta,
        roundTripPhase,
      };
    }

    // If we already passed MAX_CAVITY_LENGTH without encountering a second barrier, stop.
    if (step > MAX_CAVITY_LENGTH) {
      return { valid: false };
    }

    const key = cellKey(cx, cy);
    // Any fixed structure (wall, emitter, detector, gate, etc.) obstructs the cavity.
    if (grid.fixedCells.has(key)) {
      return { valid: false };
    }

    const piece = grid.pieces.get(key);
    if (piece) {
      if (piece.kind === 'phase_pi') {
        singlePassPhaseDelta += Math.PI;
      } else if (piece.kind === 'phase_half_pi') {
        singlePassPhaseDelta += Math.PI * 0.5;
      } else {
        // Mirrors, half mirrors, observers, energy shifters, or parallel plates break cavity clarity.
        return { valid: false };
      }
    }

    cavityCoords.push({ x: cx, y: cy });
  }

  return { valid: false };
}
