import type { PlacedPiece } from '../engine';

export const MAX_HISTORY = 100;

export interface HistoryState<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
}

export function createHistory<T>(initial: T): HistoryState<T> {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function pushHistory<T>(
  state: HistoryState<T>,
  next: T,
  maxHistory: number = MAX_HISTORY,
): HistoryState<T> {
  const limit = Math.max(0, Math.floor(maxHistory));
  const nextPast =
    limit === 0
      ? []
      : [...state.past, state.present].slice(-limit);

  return {
    past: nextPast,
    present: next,
    future: [],
  };
}

export function undoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.past.length === 0) {
    return state;
  }
  const previous = state.past[state.past.length - 1];
  if (previous === undefined) {
    return state;
  }
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
  };
}

export function redoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.future.length === 0) {
    return state;
  }
  const next = state.future[0];
  if (next === undefined) {
    return state;
  }
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
  };
}

/**
 * Resets the player-placed pieces on the board to empty while preserving
 * the pre-reset board on the undo stack so Undo immediately restores it.
 */
export function resetBoardHistory(
  state: HistoryState<readonly PlacedPiece[]>,
  maxHistory: number = MAX_HISTORY,
): HistoryState<readonly PlacedPiece[]> {
  if (state.present.length === 0) {
    return state;
  }
  return pushHistory(state, [], maxHistory);
}

export function canUndo<T>(state: HistoryState<T>): boolean {
  return state.past.length > 0;
}

export function canRedo<T>(state: HistoryState<T>): boolean {
  return state.future.length > 0;
}
