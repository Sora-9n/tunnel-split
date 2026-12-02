import type { BoardConfig, PieceKind, PlacedPiece } from '../engine';

export type ChapterId = 'ch1' | 'ch2' | 'ch3' | 'ch4' | 'ch5' | 'ch6';

/**
 * Player-facing inventory tool categories (v2).
 * Rotatable optical elements share a single inventory slot so players can freely
 * toggle orientation or phase mode (π <-> π/2).
 */
export type InventoryKind =
  | 'mirror'
  | 'splitter'
  | 'barrier_plate'
  | 'phase_shifter'
  | 'energy_shifter'
  | 'observer';

export type Inventory = Readonly<Partial<Record<InventoryKind, number>>>;

export interface ChapterUnlockRule {
  readonly prevChapterId: ChapterId;
  readonly minCleared: number;
}

export interface ChapterMeta {
  readonly id: ChapterId;
  readonly index: number;
  readonly code: string;
  readonly enTitle: string;
  readonly jaTitle: string;
  readonly description: string;
  readonly unlockRule: ChapterUnlockRule | null;
}

export interface StageDefinition {
  readonly id: string;
  readonly number: number;
  readonly chapterId: ChapterId;
  readonly title: string;
  readonly subtitleEn: string;
  readonly goal: string;
  readonly hint: string;
  readonly board: BoardConfig;
  readonly inventory: Inventory;
  readonly par: number;
  readonly officialSolution: readonly PlacedPiece[];
  readonly featuredGimmicks: readonly string[];
}

export function pieceKindToInventoryKind(kind: PieceKind): InventoryKind {
  switch (kind) {
    case 'mirror_slash':
    case 'mirror_backslash':
      return 'mirror';
    case 'splitter_slash':
    case 'splitter_backslash':
      return 'splitter';
    case 'barrier_plate_v':
    case 'barrier_plate_h':
      return 'barrier_plate';
    case 'phase_pi':
    case 'phase_half_pi':
      return 'phase_shifter';
    case 'energy_shifter':
      return 'energy_shifter';
    case 'observer':
      return 'observer';
  }
}
