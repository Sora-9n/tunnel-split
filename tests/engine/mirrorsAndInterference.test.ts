import { describe, expect, it } from 'vitest';
import {
  GRID_COLS,
  GRID_ROWS,
  INTENSITY_CUTOFF,
  MAX_TICKS,
  solveBoard,
  type BoardConfig,
  type PlacedPiece,
} from '../../src/engine';

describe('mirrors, half mirrors, and quantum interference', () => {
  it('propagates straight across the default 11x7 board and satisfies detector', () => {
    const board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'detector', id: 'd1', x: 10, y: 3, targetIntensity: 0.99 },
      ],
    };

    const res = solveBoard(board);
    expect(res.cols).toBe(GRID_COLS);
    expect(res.rows).toBe(GRID_ROWS);
    expect(res.detectors['d1']?.receivedIntensity).toBeCloseTo(1, 10);
    expect(res.detectors['d1']?.satisfied).toBe(true);
    expect(res.allDetectorsSatisfied).toBe(true);
    expect(res.truncatedByMaxTicks).toBe(false);
  });

  it('blocks waves hitting solid wall and reflects E1 100% off a single high barrier', () => {
    const board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 1, dir: 'E' },
        { kind: 'wall', x: 3, y: 1 },
        { kind: 'detector', id: 'd_wall', x: 6, y: 1, targetIntensity: 0.5 },
        { kind: 'emitter', x: 0, y: 4, dir: 'E' },
        { kind: 'high_barrier', x: 3, y: 4 },
        { kind: 'detector', id: 'd_high', x: 6, y: 4, targetIntensity: 0.5 },
      ],
    };

    const res = solveBoard(board);
    expect(res.detectors['d_wall']?.receivedIntensity).toBe(0);
    expect(res.detectors['d_high']?.receivedIntensity).toBe(0);
    expect(res.allDetectorsSatisfied).toBe(false);
    // Reflected E1 wave travels W back to emitter and is cleanly absorbed (no truncation)
    expect(res.truncatedByMaxTicks).toBe(false);
    const reflected = res.segments.find(
      (s) => s.from.x === 3 && s.from.y === 4 && s.dir === 'W',
    );
    expect(reflected).toBeDefined();
    expect(reflected?.intensity).toBeCloseTo(1, 10);
    expect(reflected?.amp.re).toBeCloseTo(-1, 10);
  });

  it('reflects 100% on normal mirrors with exact π phase inversion (-re, -im)', () => {
    // E -> mirror_slash (/) -> N (amp: (-1, 0)) -> mirror_backslash (\) -> W (amp: (+1, 0))
    const board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 1, y: 4, dir: 'E' },
        { kind: 'detector', id: 'd1', x: 1, y: 2, targetIntensity: 0.99 },
      ],
    };
    const pieces: PlacedPiece[] = [
      { kind: 'mirror_slash', x: 5, y: 4 }, // E -> N, amp = (-1, 0)
      { kind: 'mirror_backslash', x: 5, y: 2 }, // N -> W, amp = (+1, 0)
    ];

    const res = solveBoard(board, pieces);
    const det = res.detectors['d1'];
    expect(det?.receivedIntensity).toBeCloseTo(1, 10);
    expect(det?.hits[0]?.amp.re).toBeCloseTo(1, 10);
    expect(det?.hits[0]?.amp.im).toBeCloseTo(0, 10);

    // Check intermediate reflected segment after single mirror has (-1, 0)
    const afterFirstMirror = res.segments.find(
      (s) => s.from.x === 5 && s.from.y === 4 && s.dir === 'N',
    );
    expect(afterFirstMirror?.amp.re).toBeCloseTo(-1, 10);
    expect(afterFirstMirror?.amp.im).toBeCloseTo(0, 10);
  });

  it('splits 50:50 on half mirror with amp/√2 transmit and i*amp/√2 reflect', () => {
    const board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 1, y: 3, dir: 'E' },
        { kind: 'detector', id: 'transmitted', x: 7, y: 3, targetIntensity: 0.49 },
        { kind: 'detector', id: 'reflected', x: 4, y: 6, targetIntensity: 0.49 },
      ],
    };
    const pieces: PlacedPiece[] = [{ kind: 'splitter_backslash', x: 4, y: 3 }];

    const res = solveBoard(board, pieces);
    const tHit = res.detectors['transmitted']?.hits[0];
    const rHit = res.detectors['reflected']?.hits[0];

    expect(res.detectors['transmitted']?.receivedIntensity).toBeCloseTo(0.5, 10);
    expect(res.detectors['reflected']?.receivedIntensity).toBeCloseTo(0.5, 10);
    expect(tHit?.amp.re).toBeCloseTo(Math.SQRT1_2, 10);
    expect(tHit?.amp.im).toBeCloseTo(0, 10);
    expect(rHit?.amp.re).toBeCloseTo(0, 10);
    expect(rHit?.amp.im).toBeCloseTo(Math.SQRT1_2, 10);
    expect(res.allDetectorsSatisfied).toBe(true);
  });

  it('produces 100% constructive and 0% destructive interference in a Mach-Zehnder interferometer', () => {
    // Emitter (0,1) -> E -> Splitter1 \ at (2,1)
    //   Upper arm: (2,1) -> E -> Mirror \ at (5,1) -> S -> Splitter2 \ at (5,4)
    //   Lower arm: (2,1) -> S -> Mirror \ at (2,4) -> E -> Splitter2 \ at (5,4)
    // Both arms have identical length (6 ticks) -> Bright port E = 1.0, Dark port S = 0.0
    const board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 1, dir: 'E' },
        { kind: 'detector', id: 'bright', x: 8, y: 4, targetIntensity: 0.99 },
        { kind: 'dark_detector', id: 'dark', x: 5, y: 6, maxIntensity: 0.05 },
      ],
    };
    const pieces: PlacedPiece[] = [
      { kind: 'splitter_backslash', x: 2, y: 1 },
      { kind: 'mirror_backslash', x: 5, y: 1 },
      { kind: 'mirror_backslash', x: 2, y: 4 },
      { kind: 'splitter_backslash', x: 5, y: 4 },
    ];

    const res = solveBoard(board, pieces);
    expect(res.detectors['bright']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(res.detectors['dark']?.receivedIntensity).toBeCloseTo(0.0, 10);
    expect(res.detectors['bright']?.satisfied).toBe(true);
    expect(res.detectors['dark']?.satisfied).toBe(true);
    expect(res.allDetectorsSatisfied).toBe(true);

    const constructive = res.interferenceEvents.find(
      (e) => e.kind === 'constructive',
    );
    const destructive = res.interferenceEvents.find(
      (e) => e.kind === 'destructive',
    );
    expect(constructive?.outputIntensity).toBeCloseTo(1.0, 10);
    expect(destructive?.outputIntensity).toBeCloseTo(0.0, 10);
  });

  it('prunes wave packets whose intensity drops below INTENSITY_CUTOFF (0.01)', () => {
    // 7 consecutive tunnel mirrors in a row -> transmitted intensity = 0.5^7 = 0.0078125 < 0.01
    const board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'detector', id: 'end', x: 10, y: 3, targetIntensity: 0.001 },
      ],
    };
    const pieces: PlacedPiece[] = [
      { kind: 'splitter_backslash', x: 1, y: 3 }, // 0.5
      { kind: 'splitter_backslash', x: 2, y: 3 }, // 0.25
      { kind: 'splitter_backslash', x: 3, y: 3 }, // 0.125
      { kind: 'splitter_backslash', x: 4, y: 3 }, // 0.0625
      { kind: 'splitter_backslash', x: 5, y: 3 }, // 0.03125
      { kind: 'splitter_backslash', x: 6, y: 3 }, // 0.015625 (>= 0.01)
      { kind: 'splitter_backslash', x: 7, y: 3 }, // 0.0078125 (< 0.01 -> pruned!)
    ];

    const res = solveBoard(board, pieces);
    expect(Math.pow(0.5, 7)).toBeLessThan(INTENSITY_CUTOFF);
    expect(res.detectors['end']?.receivedIntensity).toBe(0);
  });

  it('terminates closed 4-mirror loops safely at MAX_TICKS (42)', () => {
    // 24-tile loop fed through a `/` tunnel mirror at (1,1):
    // Initial E transmits E into the loop; returning N reflects E back into the loop.
    // Perimeter = 24 ticks -> wave stays above INTENSITY_CUTOFF well past MAX_TICKS (42).
    const bigLoopBoard: BoardConfig = {
      cells: [{ kind: 'emitter', x: 0, y: 1, dir: 'E' }],
    };
    const bigLoopPieces: PlacedPiece[] = [
      { kind: 'splitter_slash', x: 1, y: 1 }, // E transmits E; returning N reflects E
      { kind: 'mirror_backslash', x: 9, y: 1 }, // E -> S (8 tiles)
      { kind: 'mirror_slash', x: 9, y: 5 }, // S -> W (4 tiles)
      { kind: 'mirror_backslash', x: 1, y: 5 }, // W -> N (8 tiles) -> back to (1,1)
    ];

    const res = solveBoard(bigLoopBoard, bigLoopPieces);
    expect(res.ticksSimulated).toBe(MAX_TICKS);
    expect(res.truncatedByMaxTicks).toBe(true);
  });
});
