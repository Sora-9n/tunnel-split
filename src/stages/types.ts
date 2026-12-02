import type { BoardConfig, PieceKind, PlacedPiece } from '../engine';

export type ChapterId = 'ch1' | 'ch2' | 'ch3' | 'ch4' | 'ch5';

/**
 * Player-facing inventory tool categories.
 * Rotatable optical elements share a single inventory slot so players can freely
 * toggle orientation without micromanaging slash/backslash or v/h counts.
 */
export type InventoryKind =
  | 'mirror'
  | 'splitter'
  | 'resonance'
  | 'phase_shifter'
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
    case 'res_v':
    case 'res_h':
      return 'resonance';
    case 'phase_shifter':
      return 'phase_shifter';
    case 'observer':
      return 'observer';
  }
}
