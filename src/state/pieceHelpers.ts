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
  'barrier_plate',
  'phase_shifter',
  'energy_shifter',
  'observer',
];

export interface ToolMeta {
  readonly kind: InventoryKind;
  readonly jaLabel: string;
  readonly enCode: string;
  readonly shortDesc: string;
  readonly spec: string;
  readonly rotatable: boolean;
}

export const TOOL_META: Readonly<Record<InventoryKind, ToolMeta>> = {
  mirror: {
    kind: 'mirror',
    jaLabel: '通常ミラー',
    enCode: 'MIRROR',
    shortDesc: '波を45°方向へ全反射（/・\\ 切替）',
    spec: 'MIRROR — 100%反射（位相 π 反転）',
    rotatable: true,
  },
  splitter: {
    kind: 'splitter',
    jaLabel: 'ハーフミラー',
    enCode: '50:50 HM',
    shortDesc: '波を50:50に透過・反射し合波干渉を生む',
    spec: 'HALF MIRROR — 50%透過 / 50%反射（反射 +π/2）',
    rotatable: true,
  },
  barrier_plate: {
    kind: 'barrier_plate',
    jaLabel: '障壁プレート',
    enCode: 'BARRIER',
    shortDesc: '単体では減衰透過、対向障壁と共鳴条件で100%透過',
    spec: 'BARRIER — 単体25%透過・75%反射 / 二重障壁で共鳴',
    rotatable: true,
  },
  phase_shifter: {
    kind: 'phase_shifter',
    jaLabel: '位相シフター',
    enCode: 'PHASE π/½',
    shortDesc: '通過する波の位相を π または +π/2 シフト（回転切替）',
    spec: 'PHASE — タップ/切替で π 反転 ⇄ +π/2',
    rotatable: true,
  },
  energy_shifter: {
    kind: 'energy_shifter',
    jaLabel: 'エネルギーシフター',
    enCode: 'E1 ↔ E2',
    shortDesc: '通過する波のエネルギー準位を E1 ↔ E2 へ切り替える',
    spec: 'ENERGY — 通過ごとに E1 ⇄ E2 切替',
    rotatable: false,
  },
  observer: {
    kind: 'observer',
    jaLabel: '量子観測器',
    enCode: 'OBSERVER',
    shortDesc: '経路を観測して量子干渉を崩壊させる',
    spec: 'OBSERVER — 経路観測で非干渉化（|A₁|²+|A₂|²）',
    rotatable: false,
  },
};

export const TOOL_SPECS: Readonly<Record<InventoryKind, string>> = {
  mirror: TOOL_META.mirror.spec,
  splitter: TOOL_META.splitter.spec,
  barrier_plate: TOOL_META.barrier_plate.spec,
  phase_shifter: TOOL_META.phase_shifter.spec,
  energy_shifter: TOOL_META.energy_shifter.spec,
  observer: TOOL_META.observer.spec,
};

export function defaultPieceKindForTool(tool: InventoryKind): PieceKind {
  switch (tool) {
    case 'mirror':
      return 'mirror_slash';
    case 'splitter':
      return 'splitter_slash';
    case 'barrier_plate':
      return 'barrier_plate_v';
    case 'phase_shifter':
      return 'phase_pi';
    case 'energy_shifter':
      return 'energy_shifter';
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
    case 'barrier_plate_v':
      return 'barrier_plate_h';
    case 'barrier_plate_h':
      return 'barrier_plate_v';
    case 'phase_pi':
      return 'phase_half_pi';
    case 'phase_half_pi':
      return 'phase_pi';
    case 'energy_shifter':
    case 'observer':
      return null;
  }
}

export function isRotatablePiece(kind: PieceKind): boolean {
  return rotatePieceKind(kind) !== null;
}

export function isPhaseShifterPiece(kind: PieceKind): boolean {
  return kind === 'phase_pi' || kind === 'phase_half_pi';
}

export function getPhaseShifterModeLabel(kind: PieceKind): string | null {
  if (kind === 'phase_pi') {
    return 'π';
  }
  if (kind === 'phase_half_pi') {
    return '+π/2';
  }
  return null;
}

export function getRemainingInventory(
  stage: StageDefinition,
  placedPieces: readonly PlacedPiece[],
): Record<InventoryKind, number> {
  const remaining: Record<InventoryKind, number> = {
    mirror: stage.inventory.mirror ?? 0,
    splitter: stage.inventory.splitter ?? 0,
    barrier_plate: stage.inventory.barrier_plate ?? 0,
    phase_shifter: stage.inventory.phase_shifter ?? 0,
    energy_shifter: stage.inventory.energy_shifter ?? 0,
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
