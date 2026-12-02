import type { BoardConfig, Coord, PieceKind, PlacedPiece, SolveResult } from '../engine';

export interface HoverPreview {
  readonly x: number;
  readonly y: number;
  readonly kind: PieceKind;
  readonly valid: boolean;
}

export interface DragPreview {
  readonly from: Coord;
  readonly currentX: number; // canvas-local CSS px
  readonly currentY: number; // canvas-local CSS px
  readonly hoverCell: Coord | null;
  readonly kind: PieceKind;
  readonly valid: boolean;
}

export interface RenderState {
  readonly board: BoardConfig;
  readonly placedPieces: readonly PlacedPiece[];
  readonly solveResult: SolveResult | null;
  readonly playbackState: 'idle' | 'running' | 'completed';
  readonly playheadTick: number;
  readonly phaseView: boolean;
  readonly selectedCell: Coord | null;
  readonly hoverPreview: HoverPreview | null;
  readonly dragPreview: DragPreview | null;
  readonly reducedMotion: boolean;
  readonly hasEnergyShifter?: boolean;
}

/** Internal computed geometry for mapping board grid coordinates to CSS canvas pixels. */
export interface BoardMetrics {
  readonly cssWidth: number;
  readonly cssHeight: number;
  readonly dpr: number;
  readonly cols: number;
  readonly rows: number;
  readonly cellSize: number;
  readonly originX: number;
  readonly originY: number;
  readonly boardWidth: number;
  readonly boardHeight: number;
  readonly marginTop: number;
  readonly marginLeft: number;
}
