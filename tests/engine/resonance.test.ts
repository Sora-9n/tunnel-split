import { describe, expect, it } from 'vitest';
import {
  complex,
  solveBoard,
  type BoardConfig,
  type PlacedPiece,
} from '../../src/engine';

describe('resonance plate (res_v / res_h) and thick barrier tunneling', () => {
  it('tunnels 100% in 1 tick across a 1-tile empty gap into thick_barrier (res_v, East & West) with standing wave', () => {
    const eastBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E', amp: complex(0, 1) },
        { kind: 'thick_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.99 },
      ],
    };
    // res_v at (3,3), empty gap at (4,3), thick_barrier at (5,3)
    const eastRes = solveBoard(eastBoard, [{ kind: 'res_v', x: 3, y: 3 }]);

    expect(eastRes.detectors['d1']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(eastRes.allDetectorsSatisfied).toBe(true);
    // Amplitude & phase preserved: still (0, 1)
    expect(eastRes.detectors['d1']?.hits[0]?.amp.re).toBeCloseTo(0, 10);
    expect(eastRes.detectors['d1']?.hits[0]?.amp.im).toBeCloseTo(1, 10);
    // Arrival tick check:
    // t=0: (0,3)->(1,3), t=1: (1,3)->(2,3), t=2: (2,3)->(3,3),
    // t=3: tunnel (3,3)->(5,3) in 1 tick!, t=4: (5,3)->(6,3), t=5: (6,3)->(7,3), t=6: (7,3)->(8,3) -> arrives at t=7
    expect(eastRes.detectors['d1']?.hits[0]?.tick).toBe(7);

    // Standing wave generated in the 1-tile gap (4,3)
    expect(eastRes.standingWaves).toHaveLength(1);
    expect(eastRes.standingWaves[0]).toMatchObject({
      x: 4,
      y: 3,
      orientation: 'h',
      plateCoord: { x: 3, y: 3 },
      barrierCoord: { x: 5, y: 3 },
    });
    expect(eastRes.resonanceCount).toBe(1);

    // Tunnel segment spans 2 tiles (3,3) -> (5,3) in 1 tick
    const tunnelSeg = eastRes.segments.find((s) => s.kind === 'tunnel');
    expect(tunnelSeg).toBeDefined();
    expect(tunnelSeg?.from).toEqual({ x: 3, y: 3 });
    expect(tunnelSeg?.to).toEqual({ x: 5, y: 3 });

    // West direction symmetry
    const westBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 10, y: 3, dir: 'W' },
        { kind: 'thick_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'dw', x: 2, y: 3, targetIntensity: 0.99 },
      ],
    };
    const westRes = solveBoard(westBoard, [{ kind: 'res_v', x: 7, y: 3 }]);
    expect(westRes.detectors['dw']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(westRes.standingWaves[0]).toMatchObject({ x: 6, y: 3, orientation: 'h' });
  });

  it('tunnels 100% vertically via res_h (South & North) with vertical standing wave', () => {
    const southBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 5, y: 0, dir: 'S' },
        { kind: 'thick_barrier', x: 5, y: 4 },
        { kind: 'detector', id: 'ds', x: 5, y: 6, targetIntensity: 0.99 },
      ],
    };
    const res = solveBoard(southBoard, [{ kind: 'res_h', x: 5, y: 2 }]);
    expect(res.detectors['ds']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(res.standingWaves[0]).toMatchObject({ x: 5, y: 3, orientation: 'v' });

    const northBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 5, y: 6, dir: 'N' },
        { kind: 'thick_barrier', x: 5, y: 2 },
        { kind: 'detector', id: 'dn', x: 5, y: 0, targetIntensity: 0.99 },
      ],
    };
    const resN = solveBoard(northBoard, [{ kind: 'res_h', x: 5, y: 4 }]);
    expect(resN.detectors['dn']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(resN.standingWaves[0]).toMatchObject({ x: 5, y: 3, orientation: 'v' });
  });

  it('blocks when plate orientation is not perpendicular to wave direction', () => {
    const board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'thick_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.5 },
      ],
    };
    const res = solveBoard(board, [{ kind: 'res_h', x: 3, y: 3 }]);
    expect(res.detectors['d1']?.receivedIntensity).toBe(0);
    expect(res.standingWaves).toHaveLength(0);
  });

  it('blocks when gap distance is 0 tiles (adjacent) or 2 tiles (too far)', () => {
    const baseBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'thick_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.5 },
      ],
    };

    // 0-tile gap: res_v at (4,3) adjacent to thick_barrier at (5,3)
    const zeroGap = solveBoard(baseBoard, [{ kind: 'res_v', x: 4, y: 3 }]);
    expect(zeroGap.detectors['d1']?.receivedIntensity).toBe(0);
    expect(zeroGap.standingWaves).toHaveLength(0);

    // 2-tile gap: res_v at (2,3) -> empty (3,3), empty (4,3), thick_barrier (5,3)
    const twoGap = solveBoard(baseBoard, [{ kind: 'res_v', x: 2, y: 3 }]);
    expect(twoGap.detectors['d1']?.receivedIntensity).toBe(0);
    expect(twoGap.standingWaves).toHaveLength(0);
  });

  it('blocks when the 1-tile gap contains a wall, thick_barrier, or another piece', () => {
    const wallGapBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'wall', x: 4, y: 3 },
        { kind: 'thick_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.5 },
      ],
    };
    expect(
      solveBoard(wallGapBoard, [{ kind: 'res_v', x: 3, y: 3 }]).detectors['d1']
        ?.receivedIntensity,
    ).toBe(0);

    const thickGapBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'thick_barrier', x: 4, y: 3 },
        { kind: 'thick_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.5 },
      ],
    };
    expect(
      solveBoard(thickGapBoard, [{ kind: 'res_v', x: 3, y: 3 }]).detectors['d1']
        ?.receivedIntensity,
    ).toBe(0);

    const pieceGapBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'thick_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.5 },
      ],
    };
    const pieces: PlacedPiece[] = [
      { kind: 'res_v', x: 3, y: 3 },
      { kind: 'phase_shifter', x: 4, y: 3 },
    ];
    expect(solveBoard(pieceGapBoard, pieces).detectors['d1']?.receivedIntensity).toBe(
      0,
    );
  });

  it('blocks after tunneling into the first of two consecutive thick barriers', () => {
    const doubleThickBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'thick_barrier', x: 5, y: 3 },
        { kind: 'thick_barrier', x: 6, y: 3 },
        { kind: 'detector', id: 'd1', x: 9, y: 3, targetIntensity: 0.5 },
      ],
    };
    const res = solveBoard(doubleThickBoard, [{ kind: 'res_v', x: 3, y: 3 }]);
    // Resonance succeeds into (5,3), then normal step into (6,3) thick_barrier is blocked
    expect(res.standingWaves).toHaveLength(1);
    expect(res.detectors['d1']?.receivedIntensity).toBe(0);
  });
});
