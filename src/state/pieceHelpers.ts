import {
  GRID_COLS,
  GRID_ROWS,
  isInBounds,
  type Coord,
  type PieceKind,
  type PlacedPiece,
} from '../engine';
import {
  pieceKindToInventoryKind,
  type InventoryKind,
  type StageDefinition,
} from '../stages';

export const INVENTORY_ORDER: readonly InventoryKind[] = [
  'mirror',
  'splitter',
  'resonance',
  'phase_shifter',
  'observer',
];

export interface ToolMeta {
  readonly kind: InventoryKind;
  readonly jaLabel: string;
  readonly enCode: string;
  readonly shortDesc: string;
  readonly rotatable: boolean;
}

export const TOOL_META: Readonly<Record<InventoryKind, ToolMeta>> = {
  mirror: {
    kind: 'mirror',
    jaLabel: '通常ミラー',
    enCode: 'MIRROR',
    shortDesc: '波を45°方向へ全反射（/・\\ 切替）',
    rotatable: true,
  },
  splitter: {
    kind: 'splitter',
    jaLabel: 'トンネル鏡',
    enCode: 'SPLITTER',
    shortDesc: '波を50:50に透過・反射し合波干渉を生む',
    rotatable: true,
  },
  resonance: {
    kind: 'resonance',
    jaLabel: '共鳴プレート',
    enCode: 'RESONATOR',
    shortDesc: '厚壁の1マス前で定在波を作り100%透過',
    rotatable: true,
  },
  phase_shifter: {
    kind: 'phase_shifter',
    jaLabel: '位相シフター',
    enCode: 'PHASE π',
    shortDesc: '通過する波の位相を π 反転させる',
    rotatable: false,
  },
  observer: {
    kind: 'observer',
    jaLabel: '量子観測器',
    enCode: 'OBSERVER',
    shortDesc: '経路を観測して量子干渉を崩壊させる',
    rotatable: false,
  },
};

export function defaultPieceKindForTool(tool: InventoryKind): PieceKind {
  switch (tool) {
    case 'mirror':
      return 'mirror_slash';
    case 'splitter':
      return 'splitter_slash';
    case 'resonance':
      return 'res_v';
    case 'phase_shifter':
      return 'phase_shifter';
    case 'observer':
      return 'observer';
  }
}

export function rotatePieceKind(kind: PieceKind): PieceKind | null {
  switch (kind) {
    case 'mirror_slash':
      return 'mirror_backslash';
    case 'mirror_backslash':
      return 'mirror_slash';
    case 'splitter_slash':
      return 'splitter_backslash';
    case 'splitter_backslash':
      return 'splitter_slash';
    case 'res_v':
      return 'res_h';
    case 'res_h':
      return 'res_v';
    case 'phase_shifter':
    case 'observer':
      return null;
  }
}

export function isRotatablePiece(kind: PieceKind): boolean {
  return rotatePieceKind(kind) !== null;
}

export function getRemainingInventory(
  stage: StageDefinition,
  placedPieces: readonly PlacedPiece[],
): Record<InventoryKind, number> {
  const remaining: Record<InventoryKind, number> = {
    mirror: stage.inventory.mirror ?? 0,
    splitter: stage.inventory.splitter ?? 0,
    resonance: stage.inventory.resonance ?? 0,
    phase_shifter: stage.inventory.phase_shifter ?? 0,
    observer: stage.inventory.observer ?? 0,
  };

  for (const piece of placedPieces) {
    if (piece.fixed) {
      continue;
    }
    const tool = pieceKindToInventoryKind(piece.kind);
    remaining[tool] = Math.max(0, remaining[tool] - 1);
  }

  return remaining;
}

export function canPlaceAt(
  stage: StageDefinition,
  placedPieces: readonly PlacedPiece[],
  x: number,
  y: number,
  ignoreCoord?: Coord,
): boolean {
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    return false;
  }
  const cols = stage.board.cols ?? GRID_COLS;
  const rows = stage.board.rows ?? GRID_ROWS;
  if (!isInBounds(x, y, cols, rows)) {
    return false;
  }

  for (const cell of stage.board.cells) {
    if (cell.x === x && cell.y === y) {
      return false;
    }
  }

  if (stage.board.fixedPieces) {
    for (const fixedPiece of stage.board.fixedPieces) {
      if (fixedPiece.x === x && fixedPiece.y === y) {
        return false;
      }
    }
  }

  for (const piece of placedPieces) {
    if (
      ignoreCoord &&
      piece.x === ignoreCoord.x &&
      piece.y === ignoreCoord.y
    ) {
      continue;
    }
    if (piece.x === x && piece.y === y) {
      return false;
    }
  }

  return true;
}
