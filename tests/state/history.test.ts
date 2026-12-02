import { describe, expect, it } from 'vitest';
import type { PlacedPiece } from '../../src/engine';
import {
  MAX_HISTORY,
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  resetBoardHistory,
  undoHistory,
} from '../../src/state';

describe('history stack', () => {
  it('supports push, undo, and redo transitions immutably', () => {
    const h0 = createHistory<number>(0);
    expect(h0.present).toBe(0);
    expect(canUndo(h0)).toBe(false);
    expect(canRedo(h0)).toBe(false);

    const h1 = pushHistory(h0, 1);
    const h2 = pushHistory(h1, 2);
    expect(h2.present).toBe(2);
    expect(h2.past).toEqual([0, 1]);
    expect(h2.future).toEqual([]);
    expect(canUndo(h2)).toBe(true);
    expect(canRedo(h2)).toBe(false);

    const u1 = undoHistory(h2);
    expect(u1.present).toBe(1);
    expect(u1.past).toEqual([0]);
    expect(u1.future).toEqual([2]);
    expect(canUndo(u1)).toBe(true);
    expect(canRedo(u1)).toBe(true);

    const u2 = undoHistory(u1);
    expect(u2.present).toBe(0);
    expect(u2.past).toEqual([]);
    expect(u2.future).toEqual([1, 2]);
    expect(canUndo(u2)).toBe(false);

    // Undo on empty past is a no-op
    expect(undoHistory(u2)).toBe(u2);

    const r1 = redoHistory(u2);
    expect(r1.present).toBe(1);
    expect(r1.past).toEqual([0]);
    expect(r1.future).toEqual([2]);

    const r2 = redoHistory(r1);
    expect(r2.present).toBe(2);
    expect(r2.past).toEqual([0, 1]);
    expect(r2.future).toEqual([]);
    expect(canRedo(r2)).toBe(false);

    // Redo on empty future is a no-op
    expect(redoHistory(r2)).toBe(r2);
  });

  it('clears the redo branch when pushing a new state after undo', () => {
    let history = createHistory<string>('A');
    history = pushHistory(history, 'B');
    history = pushHistory(history, 'C');
    history = undoHistory(history);

    expect(history.present).toBe('B');
    expect(history.future).toEqual(['C']);

    const branched = pushHistory(history, 'D');
    expect(branched.present).toBe('D');
    expect(branched.past).toEqual(['A', 'B']);
    expect(branched.future).toEqual([]);
    expect(canRedo(branched)).toBe(false);
  });

  it('pushes empty board on resetBoardHistory so Undo immediately restores pre-reset board', () => {
    const pieces: readonly PlacedPiece[] = [
      { kind: 'mirror_slash', x: 3, y: 5 },
      { kind: 'mirror_slash', x: 3, y: 1 },
    ];

    const empty = createHistory<readonly PlacedPiece[]>([]);
    // Reset on an already empty board does not pollute past stack
    expect(resetBoardHistory(empty)).toBe(empty);

    const populated = pushHistory(empty, pieces);
    const afterReset = resetBoardHistory(populated);
    expect(afterReset.present).toEqual([]);
    expect(canUndo(afterReset)).toBe(true);

    const restored = undoHistory(afterReset);
    expect(restored.present).toEqual(pieces);
    expect(canRedo(restored)).toBe(true);

    const reReset = redoHistory(restored);
    expect(reReset.present).toEqual([]);
  });

  it('enforces MAX_HISTORY (100) cap on past entries', () => {
    expect(MAX_HISTORY).toBe(100);

    let history = createHistory<number>(0);
    for (let i = 1; i <= 130; i += 1) {
      history = pushHistory(history, i);
    }

    expect(history.present).toBe(130);
    expect(history.past).toHaveLength(MAX_HISTORY);
    expect(history.past[0]).toBe(30);
    expect(history.past[history.past.length - 1]).toBe(129);
  });

  it('supports custom maxHistory bounds', () => {
    let history = createHistory<number>(0);
    for (let i = 1; i <= 5; i += 1) {
      history = pushHistory(history, i, 2);
    }
    expect(history.present).toBe(5);
    expect(history.past).toEqual([3, 4]);
  });
});
