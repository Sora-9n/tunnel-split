import { describe, expect, it } from 'vitest';
import {
  complex,
  computeRoundTripPhase,
  isResonantPhase,
  solveBoard,
  type BoardConfig,
  type PlacedPiece,
} from '../../src/engine';

describe('v2 unified potential barriers: single-barrier tunneling, reflection & energy conservation', () => {
  it('standard barrier (block & plate): E1 transmits 25% (0.5*amp) and reflects 75% (-√0.75*amp) with T + R = 1', () => {
    // Route reflected wave via a half-mirror-free perpendicular geometry? Even simpler:
    // Use an emitter at (1,3) -> E, barrier at (5,3), detector_T at (8,3),
    // and check reflected segment amp/intensity directly + verify emitter absorbs reflection cleanly.
    const blockBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 1, y: 3, dir: 'E' },
        { kind: 'barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd_t', x: 8, y: 3, targetIntensity: 0.25 },
      ],
    };

    const blockRes = solveBoard(blockBoard);
    const T = blockRes.detectors['d_t']?.receivedIntensity ?? 0;
    const tHit = blockRes.detectors['d_t']?.hits[0];
    const reflectSeg = blockRes.segments.find(
      (s) => s.from.x === 5 && s.from.y === 3 && s.dir === 'W',
    );
    const R = reflectSeg?.intensity ?? 0;

    expect(T).toBeCloseTo(0.25, 10);
    expect(tHit?.amp.re).toBeCloseTo(0.5, 10);
    expect(tHit?.amp.im).toBeCloseTo(0, 10);
    expect(R).toBeCloseTo(0.75, 10);
    expect(reflectSeg?.amp.re).toBeCloseTo(-Math.sqrt(0.75), 10);
    expect(reflectSeg?.amp.im).toBeCloseTo(0, 10);
    expect(T + R).toBeCloseTo(1.0, 10);
    expect(blockRes.truncatedByMaxTicks).toBe(false);

    // Same physics for barrier_plate_v hit perpendicularly (E)
    const plateBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 1, y: 3, dir: 'E' },
        { kind: 'detector', id: 'd_t', x: 8, y: 3, targetIntensity: 0.25 },
      ],
    };
    const plateRes = solveBoard(plateBoard, [{ kind: 'barrier_plate_v', x: 5, y: 3 }]);
    const plateT = plateRes.detectors['d_t']?.receivedIntensity ?? 0;
    const plateReflect = plateRes.segments.find(
      (s) => s.from.x === 5 && s.from.y === 3 && s.dir === 'W',
    );
    expect(plateT).toBeCloseTo(0.25, 10);
    expect(plateReflect?.intensity ?? 0).toBeCloseTo(0.75, 10);
    expect(plateT + (plateReflect?.intensity ?? 0)).toBeCloseTo(1.0, 10);
  });

  it('standard barrier (block & plate): E2 transmits 100% (E2 > V) with 0% reflection', () => {
    const board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd_t', x: 9, y: 3, targetIntensity: 0.99 },
      ],
    };
    const pieces: PlacedPiece[] = [
      { kind: 'energy_shifter', x: 2, y: 3 },
      { kind: 'barrier_plate_v', x: 7, y: 3 },
    ];

    const res = solveBoard(board, pieces);
    expect(res.detectors['d_t']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(res.detectors['d_t']?.hits[0]?.energy).toBe(2);
    expect(res.allDetectorsSatisfied).toBe(true);
    // Zero westward reflected segments anywhere
    expect(res.segments.some((s) => s.dir === 'W')).toBe(false);
  });

  it('high barrier: E1 transmits 0% and reflects 100% (-amp); E2 transmits 25% and reflects 75% with T + R = 1', () => {
    const baseBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'high_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd_t', x: 9, y: 3, targetIntensity: 0.25 },
      ],
    };

    // E1 on high_barrier -> 0% T, 100% R (-amp)
    const e1Res = solveBoard(baseBoard);
    const e1T = e1Res.detectors['d_t']?.receivedIntensity ?? 0;
    const e1Reflect = e1Res.segments.find(
      (s) => s.from.x === 5 && s.from.y === 3 && s.dir === 'W',
    );
    const e1R = e1Reflect?.intensity ?? 0;
    expect(e1T).toBe(0);
    expect(e1R).toBeCloseTo(1.0, 10);
    expect(e1Reflect?.amp.re).toBeCloseTo(-1, 10);
    expect(e1T + e1R).toBeCloseTo(1.0, 10);
    expect(e1Res.truncatedByMaxTicks).toBe(false);

    // E2 on high_barrier -> 25% T (0.5*amp), 75% R (-√0.75*amp)
    // Note: reflected E2 wave passes back through energy_shifter at (2,3) -> E1 and gets absorbed by emitter at (0,3)
    const e2Res = solveBoard(baseBoard, [{ kind: 'energy_shifter', x: 2, y: 3 }]);
    const e2T = e2Res.detectors['d_t']?.receivedIntensity ?? 0;
    const e2Reflect = e2Res.segments.find(
      (s) => s.from.x === 5 && s.from.y === 3 && s.dir === 'W',
    );
    const e2R = e2Reflect?.intensity ?? 0;
    expect(e2T).toBeCloseTo(0.25, 10);
    expect(e2Res.detectors['d_t']?.hits[0]?.energy).toBe(2);
    expect(e2R).toBeCloseTo(0.75, 10);
    expect(e2Reflect?.amp.re).toBeCloseTo(-Math.sqrt(0.75), 10);
    expect(e2Reflect?.energy).toBe(2);
    expect(e2T + e2R).toBeCloseTo(1.0, 10);
    expect(e2Res.truncatedByMaxTicks).toBe(false);
  });

  it('barrier_plate passes parallel incidence straight through without attenuation or reflection', () => {
    // E traveling through barrier_plate_h (`-`) is parallel -> 100% straight pass-through
    const board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.99 },
      ],
    };
    const res = solveBoard(board, [{ kind: 'barrier_plate_h', x: 4, y: 3 }]);
    expect(res.detectors['d1']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(res.segments.some((s) => s.dir === 'W')).toBe(false);
  });

  it('reflects off high_barrier back through a mirror to emitter and absorbs cleanly without looping', () => {
    // Emitter (1,1) -> S (+1) -> mirror_backslash (\) at (1,4) -> E (-1) -> high_barrier at (5,4)
    // -> reflects W (+1) -> mirror_backslash (\) at (1,4) -> N (-1, 3rd π flip) -> emitter absorbs cleanly!
    const board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 1, y: 1, dir: 'S' },
        { kind: 'high_barrier', x: 5, y: 4 },
      ],
    };
    const res = solveBoard(board, [{ kind: 'mirror_backslash', x: 1, y: 4 }]);
    expect(res.truncatedByMaxTicks).toBe(false);
    const returnNorth = res.segments.find(
      (s) => s.from.x === 1 && s.from.y === 4 && s.dir === 'N',
    );
    expect(returnNorth?.intensity).toBeCloseTo(1.0, 10);
    expect(returnNorth?.amp.re).toBeCloseTo(-1.0, 10);
  });
});

describe('v2 double-barrier resonant tunneling (round-trip phase Φ = 2 k_E L + 2 ΣΔφ + π)', () => {
  it('verifies analytic round-trip phase helper for E1 and E2 across L=1,2,3 and cavity phase shifters', () => {
    // E1 (k1 = π/2): L=1 -> 2π (resonant), L=2 -> 3π (off), L=3 -> 4π (resonant)
    expect(isResonantPhase(computeRoundTripPhase(1, 1, 0))).toBe(true);
    expect(isResonantPhase(computeRoundTripPhase(1, 2, 0))).toBe(false);
    expect(isResonantPhase(computeRoundTripPhase(1, 3, 0))).toBe(true);

    // E1, L=2 + cavity phase_half_pi (+π/2 single pass -> +π round trip) -> 4π (resonant)
    expect(isResonantPhase(computeRoundTripPhase(1, 2, Math.PI / 2))).toBe(true);
    // E1, L=2 + cavity phase_pi (+π single pass -> +2π round trip) -> 5π (off)
    expect(isResonantPhase(computeRoundTripPhase(1, 2, Math.PI))).toBe(false);

    // E2 (k2 = 3π/4): L=1 -> 5π/2 (off), L=2 -> 4π (resonant), L=3 -> 11π/2 (off)
    expect(isResonantPhase(computeRoundTripPhase(2, 1, 0))).toBe(false);
    expect(isResonantPhase(computeRoundTripPhase(2, 2, 0))).toBe(true);
    expect(isResonantPhase(computeRoundTripPhase(2, 3, 0))).toBe(false);
  });

  it('E1 resonates 100% across L=1 and L=3 cavities (East, West, North, South) with standing waves', () => {
    // E1, L=1 East: barrier_plate_v (3,3), empty (4,3), high_barrier (5,3)
    const eastL1Board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E', amp: complex(0, 1) },
        { kind: 'high_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.99 },
      ],
    };
    const eastL1 = solveBoard(eastL1Board, [{ kind: 'barrier_plate_v', x: 3, y: 3 }]);
    expect(eastL1.detectors['d1']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(eastL1.detectors['d1']?.hits[0]?.amp.re).toBeCloseTo(0, 10);
    expect(eastL1.detectors['d1']?.hits[0]?.amp.im).toBeCloseTo(1, 10);
    expect(eastL1.standingWaves).toHaveLength(1);
    expect(eastL1.standingWaves[0]).toMatchObject({
      x: 4,
      y: 3,
      orientation: 'h',
      cavityLength: 1,
      energy: 1,
      plateCoord: { x: 3, y: 3 },
      barrierCoord: { x: 5, y: 3 },
    });
    expect(eastL1.resonanceCount).toBe(1);
    expect(eastL1.segments.some((s) => s.dir === 'W')).toBe(false);

    // E1, L=3 East: barrier_plate_v (2,3), empty (3,3),(4,3),(5,3), high_barrier (6,3)
    const eastL3Board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'high_barrier', x: 6, y: 3 },
        { kind: 'detector', id: 'd3', x: 9, y: 3, targetIntensity: 0.99 },
      ],
    };
    const eastL3 = solveBoard(eastL3Board, [{ kind: 'barrier_plate_v', x: 2, y: 3 }]);
    expect(eastL3.detectors['d3']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(eastL3.standingWaves).toHaveLength(3);
    expect(eastL3.standingWaves.map((sw) => sw.x)).toEqual([3, 4, 5]);
    expect(eastL3.standingWaves.every((sw) => sw.cavityLength === 3)).toBe(true);
    expect(eastL3.resonanceCount).toBe(1);
    expect(eastL3.segments.some((s) => s.dir === 'W')).toBe(false);

    // West symmetry (L=1)
    const westBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 10, y: 3, dir: 'W' },
        { kind: 'high_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'dw', x: 2, y: 3, targetIntensity: 0.99 },
      ],
    };
    const westRes = solveBoard(westBoard, [{ kind: 'barrier_plate_v', x: 7, y: 3 }]);
    expect(westRes.detectors['dw']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(westRes.standingWaves[0]).toMatchObject({ x: 6, y: 3, orientation: 'h' });

    // South & North symmetry (L=1)
    const southBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 5, y: 0, dir: 'S' },
        { kind: 'high_barrier', x: 5, y: 4 },
        { kind: 'detector', id: 'ds', x: 5, y: 6, targetIntensity: 0.99 },
      ],
    };
    const southRes = solveBoard(southBoard, [{ kind: 'barrier_plate_h', x: 5, y: 2 }]);
    expect(southRes.detectors['ds']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(southRes.standingWaves[0]).toMatchObject({ x: 5, y: 3, orientation: 'v' });

    const northBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 5, y: 6, dir: 'N' },
        { kind: 'high_barrier', x: 5, y: 2 },
        { kind: 'detector', id: 'dn', x: 5, y: 0, targetIntensity: 0.99 },
      ],
    };
    const northRes = solveBoard(northBoard, [{ kind: 'barrier_plate_h', x: 5, y: 4 }]);
    expect(northRes.detectors['dn']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(northRes.standingWaves[0]).toMatchObject({ x: 5, y: 3, orientation: 'v' });
  });

  it('E1 at L=2 does NOT resonate and falls back to single-barrier tunneling + reflection (never deletes wave)', () => {
    // Two standard barriers separated by L=2 empty cells: (3,3) and (6,3)
    const standardPairBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'barrier', x: 3, y: 3 },
        { kind: 'barrier', x: 6, y: 3 },
        { kind: 'detector', id: 'd_out', x: 9, y: 3, targetIntensity: 0.01 },
      ],
    };
    const stdRes = solveBoard(standardPairBoard);
    expect(stdRes.standingWaves).toHaveLength(0);
    expect(stdRes.resonanceCount).toBe(0);
    // Front barrier reflects 75% W and transmits 25% E; back barrier transmits 25% of that (6.25%+)
    const firstReflect = stdRes.segments.find(
      (s) => s.from.x === 3 && s.from.y === 3 && s.dir === 'W',
    );
    expect(firstReflect?.intensity).toBeCloseTo(0.75, 10);
    expect(stdRes.detectors['d_out']?.receivedIntensity).toBeGreaterThan(0.06);
    expect(stdRes.detectors['d_out']?.receivedIntensity).toBeLessThan(0.25);

    // barrier_plate_v (2,3) + high_barrier (5,3) at L=2: non-resonant -> 0% through high_barrier, 75% reflected at plate
    const highPairBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'high_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd_out', x: 8, y: 3, targetIntensity: 0.5 },
      ],
    };
    const highRes = solveBoard(highPairBoard, [{ kind: 'barrier_plate_v', x: 2, y: 3 }]);
    expect(highRes.standingWaves).toHaveLength(0);
    expect(highRes.detectors['d_out']?.receivedIntensity).toBe(0);
    const plateReflect = highRes.segments.find(
      (s) => s.from.x === 2 && s.from.y === 3 && s.dir === 'W',
    );
    expect(plateReflect?.intensity).toBeCloseTo(0.75, 10);
  });

  it('E1 at L=2 WITH cavity phase_half_pi resonates 100% (+π/2 single-pass phase); WITH cavity phase_pi stays non-resonant', () => {
    const board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'high_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.99 },
      ],
    };

    // L=2 cavity: (3,3) and (4,3) between barrier_plate_v(2,3) and high_barrier(5,3)
    const resonantRes = solveBoard(board, [
      { kind: 'barrier_plate_v', x: 2, y: 3 },
      { kind: 'phase_half_pi', x: 3, y: 3 },
    ]);
    expect(resonantRes.detectors['d1']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(resonantRes.detectors['d1']?.hits[0]?.amp.re).toBeCloseTo(0, 10);
    expect(resonantRes.detectors['d1']?.hits[0]?.amp.im).toBeCloseTo(1, 10);
    expect(resonantRes.standingWaves).toHaveLength(2);
    expect(resonantRes.standingWaves.map((sw) => sw.x)).toEqual([3, 4]);
    expect(resonantRes.resonanceCount).toBe(1);
    expect(resonantRes.segments.some((s) => s.dir === 'W')).toBe(false);

    // Replace phase_half_pi with phase_pi in L=2 cavity -> 2*(π) round-trip ≡ 0 -> still non-resonant!
    const nonResonantRes = solveBoard(board, [
      { kind: 'barrier_plate_v', x: 2, y: 3 },
      { kind: 'phase_pi', x: 3, y: 3 },
    ]);
    expect(nonResonantRes.standingWaves).toHaveLength(0);
    expect(nonResonantRes.resonanceCount).toBe(0);
    expect(nonResonantRes.detectors['d1']?.receivedIntensity).toBe(0);
  });

  it('E1 at L=1 WITH cavity phase_pi stays resonant and applies π single-pass phase flip', () => {
    const board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'high_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.99 },
      ],
    };
    const res = solveBoard(board, [
      { kind: 'barrier_plate_v', x: 3, y: 3 },
      { kind: 'phase_pi', x: 4, y: 3 },
    ]);
    expect(res.detectors['d1']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(res.detectors['d1']?.hits[0]?.amp.re).toBeCloseTo(-1, 10);
    expect(res.detectors['d1']?.hits[0]?.amp.im).toBeCloseTo(0, 10);
    expect(res.standingWaves).toHaveLength(1);
  });

  it('E2 resonates 100% at L=2 even through high_barrier, and does NOT resonate at L=1 (falls back to single-barrier rule)', () => {
    const board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'high_barrier', x: 6, y: 3 },
        { kind: 'detector', id: 'd1', x: 9, y: 3, targetIntensity: 0.99 },
      ],
    };

    // E2 at L=2: energy_shifter at (1,3), barrier_plate_v at (3,3), empty (4,3),(5,3), high_barrier at (6,3)
    const l2Res = solveBoard(board, [
      { kind: 'energy_shifter', x: 1, y: 3 },
      { kind: 'barrier_plate_v', x: 3, y: 3 },
    ]);
    expect(l2Res.detectors['d1']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(l2Res.detectors['d1']?.hits[0]?.energy).toBe(2);
    expect(l2Res.standingWaves).toHaveLength(2);
    expect(l2Res.standingWaves.every((sw) => sw.energy === 2 && sw.cavityLength === 2)).toBe(true);
    expect(l2Res.resonanceCount).toBe(1);
    expect(l2Res.segments.some((s) => s.dir === 'W')).toBe(false);

    // E2 at L=1: energy_shifter at (1,3), barrier_plate_v at (4,3), empty (5,3), high_barrier at (6,3)
    // Non-resonant! Falls back: plate transmits 100% E2 -> high_barrier transmits 25% E2 & reflects 75% E2!
    const l1Res = solveBoard(board, [
      { kind: 'energy_shifter', x: 1, y: 3 },
      { kind: 'barrier_plate_v', x: 4, y: 3 },
    ]);
    expect(l1Res.standingWaves).toHaveLength(0);
    expect(l1Res.resonanceCount).toBe(0);
    const T = l1Res.detectors['d1']?.receivedIntensity ?? 0;
    const reflectSeg = l1Res.segments.find(
      (s) => s.from.x === 6 && s.from.y === 3 && s.dir === 'W',
    );
    const R = reflectSeg?.intensity ?? 0;
    expect(T).toBeCloseTo(0.25, 10);
    expect(R).toBeCloseTo(0.75, 10);
    expect(T + R).toBeCloseTo(1.0, 10);
  });

  it('supports fixed block-to-block resonance (high_barrier + high_barrier at L=1 for E1)', () => {
    const board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'high_barrier', x: 3, y: 3 },
        { kind: 'high_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.99 },
      ],
    };
    const res = solveBoard(board);
    expect(res.detectors['d1']?.receivedIntensity).toBeCloseTo(1.0, 10);
    expect(res.standingWaves).toHaveLength(1);
    expect(res.standingWaves[0]?.x).toBe(4);
    expect(res.resonanceCount).toBe(1);
  });

  it('does not resonate when cavity is obstructed by a wall, adjacent barrier (L=0), or non-phase piece', () => {
    // Wall in gap
    const wallGapBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'wall', x: 4, y: 3 },
        { kind: 'high_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.5 },
      ],
    };
    const wallRes = solveBoard(wallGapBoard, [{ kind: 'barrier_plate_v', x: 3, y: 3 }]);
    expect(wallRes.standingWaves).toHaveLength(0);
    expect(wallRes.detectors['d1']?.receivedIntensity).toBe(0);

    // Adjacent L=0
    const zeroGapBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'high_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.5 },
      ],
    };
    const zeroRes = solveBoard(zeroGapBoard, [{ kind: 'barrier_plate_v', x: 4, y: 3 }]);
    expect(zeroRes.standingWaves).toHaveLength(0);
    expect(zeroRes.detectors['d1']?.receivedIntensity).toBe(0);

    // Non-phase piece (mirror) in gap blocks cavity
    const mirrorGapRes = solveBoard(zeroGapBoard, [
      { kind: 'barrier_plate_v', x: 3, y: 3 },
      { kind: 'mirror_slash', x: 4, y: 3 },
    ]);
    expect(mirrorGapRes.standingWaves).toHaveLength(0);
    expect(mirrorGapRes.detectors['d1']?.receivedIntensity).toBe(0);
  });

  it('traverses L=1, L=2, L=3 resonant cavities at equal speed (durationTicks = L+1) matching free-propagation arrival ticks', () => {
    const freeBoard: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'detector', id: 'd', x: 9, y: 3, targetIntensity: 0.99 },
      ],
    };
    const freeRes = solveBoard(freeBoard);
    const freeArrivalTick = freeRes.detectors['d']?.hits[0]?.tick;
    expect(freeArrivalTick).toBe(9);
    expect(freeRes.segments.every((s) => s.durationTicks === 1)).toBe(true);

    // L=1 (E1): plate at (2,3), empty (3,3), high_barrier at (4,3) -> durationTicks = 2
    const l1Board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'high_barrier', x: 4, y: 3 },
        { kind: 'detector', id: 'd', x: 9, y: 3, targetIntensity: 0.99 },
      ],
    };
    const l1Res = solveBoard(l1Board, [{ kind: 'barrier_plate_v', x: 2, y: 3 }]);
    const l1Tunnel = l1Res.segments.find((s) => s.kind === 'tunnel');
    expect(l1Tunnel?.tick).toBe(2);
    expect(l1Tunnel?.durationTicks).toBe(2);
    expect(l1Res.detectors['d']?.hits[0]?.tick).toBe(freeArrivalTick);
    expect(l1Res.truncatedByMaxTicks).toBe(false);

    // L=2 (E1 + phase_half_pi): plate at (2,3), cavity (3,3),(4,3), high_barrier at (5,3) -> durationTicks = 3
    const l2Board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'high_barrier', x: 5, y: 3 },
        { kind: 'detector', id: 'd', x: 9, y: 3, targetIntensity: 0.99 },
      ],
    };
    const l2Res = solveBoard(l2Board, [
      { kind: 'barrier_plate_v', x: 2, y: 3 },
      { kind: 'phase_half_pi', x: 3, y: 3 },
    ]);
    const l2Tunnel = l2Res.segments.find((s) => s.kind === 'tunnel');
    expect(l2Tunnel?.tick).toBe(2);
    expect(l2Tunnel?.durationTicks).toBe(3);
    expect(l2Res.detectors['d']?.hits[0]?.tick).toBe(freeArrivalTick);
    expect(l2Res.truncatedByMaxTicks).toBe(false);

    // L=2 (E2): energy_shifter at (1,3), plate at (2,3), empty (3,3),(4,3), high_barrier at (5,3) -> durationTicks = 3
    const l2E2Res = solveBoard(l2Board, [
      { kind: 'energy_shifter', x: 1, y: 3 },
      { kind: 'barrier_plate_v', x: 2, y: 3 },
    ]);
    const l2E2Tunnel = l2E2Res.segments.find((s) => s.kind === 'tunnel');
    expect(l2E2Tunnel?.tick).toBe(2);
    expect(l2E2Tunnel?.durationTicks).toBe(3);
    expect(l2E2Res.detectors['d']?.hits[0]?.tick).toBe(freeArrivalTick);
    expect(l2E2Res.truncatedByMaxTicks).toBe(false);

    // L=3 (E1): plate at (2,3), empty (3,3),(4,3),(5,3), high_barrier at (6,3) -> durationTicks = 4
    const l3Board: BoardConfig = {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'high_barrier', x: 6, y: 3 },
        { kind: 'detector', id: 'd', x: 9, y: 3, targetIntensity: 0.99 },
      ],
    };
    const l3Res = solveBoard(l3Board, [{ kind: 'barrier_plate_v', x: 2, y: 3 }]);
    const l3Tunnel = l3Res.segments.find((s) => s.kind === 'tunnel');
    expect(l3Tunnel?.tick).toBe(2);
    expect(l3Tunnel?.durationTicks).toBe(4);
    expect(l3Res.detectors['d']?.hits[0]?.tick).toBe(freeArrivalTick);
    expect(l3Res.truncatedByMaxTicks).toBe(false);
  });

  it('flags truncatedByMaxTicks when a delayed resonant packet is still in flight beyond maxTicks', () => {
    const board: BoardConfig = {
      maxTicks: 4,
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        { kind: 'high_barrier', x: 6, y: 3 },
        { kind: 'detector', id: 'd', x: 9, y: 3, targetIntensity: 0.99 },
      ],
    };
    // Enters (2,3) at tick 2, L=3 arrives at (6,3) at tick 6 > maxTicks(4)
    const res = solveBoard(board, [{ kind: 'barrier_plate_v', x: 2, y: 3 }]);
    expect(res.truncatedByMaxTicks).toBe(true);
    expect(res.detectors['d']?.receivedIntensity).toBe(0);
  });
});
