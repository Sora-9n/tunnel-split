import type { Complex } from './complex';

export type Dir = 'N' | 'E' | 'S' | 'W';

export interface Coord {
  readonly x: number;
  readonly y: number;
}

/**
 * Empty string '' represents an unobserved coherent quantum state.
 * Non-empty strings encode the sequence of Quantum Observers visited,
 * making waves with different tags mutually incoherent (classical intensity sum).
 */
export type CoherenceTag = string;

export type FixedCell =
  | { readonly kind: 'wall' }
  | { readonly kind: 'thick_barrier' }
  | { readonly kind: 'emitter'; readonly dir: Dir; readonly amp?: Complex }
  | { readonly kind: 'detector'; readonly id: string; readonly targetIntensity: number }
  | { readonly kind: 'dark_detector'; readonly id: string; readonly maxIntensity?: number }
  | {
      readonly kind: 'intensity_gate';
      readonly threshold?: number;
      readonly allowedDirs?: readonly Dir[];
    };

export type PlacedFixedCell = FixedCell & Coord;

export type PieceKind =
  | 'mirror_slash'
  | 'mirror_backslash'
  | 'splitter_slash'
  | 'splitter_backslash'
  | 'res_v'
  | 'res_h'
  | 'phase_shifter'
  | 'observer';

export interface PlacedPiece extends Coord {
  readonly kind: PieceKind;
  readonly fixed?: boolean;
  /** Optional explicit observer ID (defaults to `obs:${x},${y}`). */
  readonly id?: string;
}

export interface BoardConfig {
  readonly cols?: number;
  readonly rows?: number;
  readonly cells: readonly PlacedFixedCell[];
  readonly fixedPieces?: readonly PlacedPiece[];
  readonly maxTicks?: number;
}

export type SegmentKind = 'normal' | 'tunnel';

export interface WaveSegment {
  readonly from: Coord;
  readonly to: Coord;
  readonly dir: Dir;
  readonly tick: number;
  readonly amp: Complex;
  readonly intensity: number;
  readonly tag: CoherenceTag;
  readonly kind: SegmentKind;
}

export interface StandingWaveEvent extends Coord {
  readonly orientation: 'h' | 'v';
  readonly tick: number;
  readonly amp: Complex;
  readonly intensity: number;
  readonly tag: CoherenceTag;
  readonly plateCoord: Coord;
  readonly barrierCoord: Coord;
}

export type InterferenceKind = 'constructive' | 'destructive' | 'partial';

export interface InterferenceEvent extends Coord {
  readonly dir: Dir;
  readonly tick: number;
  readonly tag: CoherenceTag;
  readonly kind: InterferenceKind;
  readonly inputIntensities: readonly number[];
  readonly outputIntensity: number;
  readonly outputAmp: Complex;
}

export interface GateEvent extends Coord {
  readonly tick: number;
  readonly opened: boolean;
  readonly totalIntensity: number;
  readonly threshold: number;
}

export interface ObserverEvent extends Coord {
  readonly tick: number;
  readonly observerId: string;
  readonly inputTag: CoherenceTag;
  readonly outputTag: CoherenceTag;
  readonly intensity: number;
}

export interface DetectorHit {
  readonly tick: number;
  readonly dir: Dir;
  readonly amp: Complex;
  readonly intensity: number;
  readonly tag: CoherenceTag;
}

export interface DetectorResult extends Coord {
  readonly id: string;
  readonly kind: 'detector' | 'dark_detector';
  readonly receivedIntensity: number;
  readonly threshold: number;
  readonly satisfied: boolean;
  readonly hits: readonly DetectorHit[];
}

export interface SolveResult {
  readonly cols: number;
  readonly rows: number;
  readonly segments: readonly WaveSegment[];
  readonly standingWaves: readonly StandingWaveEvent[];
  readonly interferenceEvents: readonly InterferenceEvent[];
  readonly gateEvents: readonly GateEvent[];
  readonly observerEvents: readonly ObserverEvent[];
  readonly detectors: Readonly<Record<string, DetectorResult>>;
  readonly allDetectorsSatisfied: boolean;
  readonly ticksSimulated: number;
  readonly truncatedByMaxTicks: boolean;
  readonly resonanceCount: number;
}

export const DIR_DELTA: Readonly<Record<Dir, Coord>> = {
  N: { x: 0, y: -1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: 1 },
  W: { x: -1, y: 0 },
};

export function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function isInBounds(x: number, y: number, cols: number, rows: number): boolean {
  return x >= 0 && x < cols && y >= 0 && y < rows;
}

/**
 * Reflect a beam direction off a 45-degree mirror or tunnel mirror.
 * Screen coordinates: +x is East, +y is South.
 * - `/` (slash): E <-> N, W <-> S
 * - `\` (backslash): E <-> S, W <-> N
 */
export function reflectDir(dir: Dir, orientation: 'slash' | 'backslash'): Dir {
  if (orientation === 'slash') {
    switch (dir) {
      case 'E':
        return 'N';
      case 'N':
        return 'E';
      case 'W':
        return 'S';
      case 'S':
        return 'W';
    }
  }
  switch (dir) {
    case 'E':
      return 'S';
    case 'S':
      return 'E';
    case 'W':
      return 'N';
    case 'N':
      return 'W';
  }
}
