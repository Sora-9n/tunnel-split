import { describe, expect, it } from 'vitest';
import {
  solveBoard,
  type BoardConfig,
  type PlacedPiece,
} from '../../src/engine';

describe('quantum gimmicks: phase shifters (π / +π/2), energy shifter, intensity gate, and quantum observer', () => {
  describe('phase_pi (π phase inversion) and phase_half_pi (+π/2 phase shift)', () => {
    it('phase_pi inverts phase by π on single pass and restores original phase on double pass', () => {
      const board: BoardConfig = {
        cells: [
          { kind: 'emitter', x: 0, y: 3, dir: 'E' },
          { kind: 'detector', id: 'd1', x: 6, y: 3, targetIntensity: 0.99 },
        ],
      };

      const single = solveBoard(board, [{ kind: 'phase_pi', x: 2, y: 3 }]);
      expect(single.detectors['d1']?.receivedIntensity).toBeCloseTo(1, 10);
      expect(single.detectors['d1']?.hits[0]?.amp.re).toBeCloseTo(-1, 10);
      expect(single.detectors['d1']?.hits[0]?.amp.im).toBeCloseTo(0, 10);

      const double = solveBoard(board, [
        { kind: 'phase_pi', x: 2, y: 3 },
        { kind: 'phase_pi', x: 4, y: 3 },
      ]);
      expect(double.detectors['d1']?.receivedIntensity).toBeCloseTo(1, 10);
      expect(double.detectors['d1']?.hits[0]?.amp.re).toBeCloseTo(1, 10);
      expect(double.detectors['d1']?.hits[0]?.amp.im).toBeCloseTo(0, 10);
    });

    it('phase_half_pi shifts phase by +π/2 (-im, +re) per pass and swaps Mach-Zehnder ports when stacked twice', () => {
      const lineBoard: BoardConfig = {
        cells: [
          { kind: 'emitter', x: 0, y: 3, dir: 'E' },
          { kind: 'detector', id: 'd1', x: 7, y: 3, targetIntensity: 0.99 },
        ],
      };

      // Single pass: (1, 0) -> (0, 1)
      const onePass = solveBoard(lineBoard, [{ kind: 'phase_half_pi', x: 2, y: 3 }]);
      expect(onePass.detectors['d1']?.hits[0]?.amp.re).toBeCloseTo(0, 10);
      expect(onePass.detectors['d1']?.hits[0]?.amp.im).toBeCloseTo(1, 10);

      // Double pass: (1, 0) -> (0, 1) -> (-1, 0)
      const twoPass = solveBoard(lineBoard, [
        { kind: 'phase_half_pi', x: 2, y: 3 },
        { kind: 'phase_half_pi', x: 4, y: 3 },
      ]);
      expect(twoPass.detectors['d1']?.hits[0]?.amp.re).toBeCloseTo(-1, 10);
      expect(twoPass.detectors['d1']?.hits[0]?.amp.im).toBeCloseTo(0, 10);

      // Single phase_half_pi in one Mach-Zehnder arm -> quadrature 50/50 split on both ports
      const mzBoard: BoardConfig = {
        cells: [
          { kind: 'emitter', x: 0, y: 1, dir: 'E' },
          { kind: 'detector', id: 'east_port', x: 8, y: 4, targetIntensity: 0.5 },
          { kind: 'detector', id: 'south_port', x: 5, y: 6, targetIntensity: 0.5 },
        ],
      };
      const mzQuad = solveBoard(mzBoard, [
        { kind: 'splitter_backslash', x: 2, y: 1 },
        { kind: 'mirror_backslash', x: 5, y: 1 },
        { kind: 'mirror_backslash', x: 2, y: 4 },
        { kind: 'phase_half_pi', x: 3, y: 4 },
        { kind: 'splitter_backslash', x: 5, y: 4 },
      ]);
      expect(mzQuad.detectors['east_port']?.receivedIntensity).toBeCloseTo(0.5, 10);
      expect(mzQuad.detectors['south_port']?.receivedIntensity).toBeCloseTo(0.5, 10);
    });

    it('phase_pi swaps bright (1.0) and dark (0.0) ports when placed in one Mach-Zehnder arm', () => {
      const board: BoardConfig = {
        cells: [
          { kind: 'emitter', x: 0, y: 1, dir: 'E' },
          { kind: 'dark_detector', id: 'east_port', x: 8, y: 4, maxIntensity: 0.05 },
          { kind: 'detector', id: 'south_port', x: 5, y: 6, targetIntensity: 0.99 },
        ],
      };
      const pieces: PlacedPiece[] = [
        { kind: 'splitter_backslash', x: 2, y: 1 },
        { kind: 'mirror_backslash', x: 5, y: 1 },
        { kind: 'mirror_backslash', x: 2, y: 4 },
        { kind: 'phase_pi', x: 3, y: 4 }, // π flip on lower arm
        { kind: 'splitter_backslash', x: 5, y: 4 },
      ];

      const res = solveBoard(board, pieces);
      expect(res.detectors['east_port']?.receivedIntensity).toBeCloseTo(0.0, 10);
      expect(res.detectors['south_port']?.receivedIntensity).toBeCloseTo(1.0, 10);
      expect(res.allDetectorsSatisfied).toBe(true);
    });
  });

  describe('energy_shifter (E1 <-> E2 toggle & non-interfering E1 + E2 sum)', () => {
    it('toggles energy E1 -> E2 -> E1 with 100% transmission and logs energyShiftEvents', () => {
      const board: BoardConfig = {
        cells: [
          { kind: 'emitter', x: 0, y: 3, dir: 'E' },
          { kind: 'detector', id: 'd1', x: 7, y: 3, targetIntensity: 0.99 },
        ],
      };

      const single = solveBoard(board, [{ kind: 'energy_shifter', x: 2, y: 3 }]);
      expect(single.detectors['d1']?.receivedIntensity).toBeCloseTo(1.0, 10);
      expect(single.detectors['d1']?.hits[0]?.energy).toBe(2);
      expect(single.energyShiftEvents).toHaveLength(1);
      expect(single.energyShiftEvents[0]).toMatchObject({
        x: 2,
        y: 3,
        fromEnergy: 1,
        toEnergy: 2,
      });

      const double = solveBoard(board, [
        { kind: 'energy_shifter', x: 2, y: 3 },
        { kind: 'energy_shifter', x: 4, y: 3 },
      ]);
      expect(double.detectors['d1']?.receivedIntensity).toBeCloseTo(1.0, 10);
      expect(double.detectors['d1']?.hits[0]?.energy).toBe(1);
      expect(double.energyShiftEvents).toHaveLength(2);
      expect(double.energyShiftEvents[1]).toMatchObject({
        x: 4,
        y: 3,
        fromEnergy: 2,
        toEnergy: 1,
      });
    });

    it('sums E1 and E2 waves incoherently (|A_E1|^2 + |A_E2|^2 = 0.50 on both Mach-Zehnder ports, zero interference)', () => {
      const board: BoardConfig = {
        cells: [
          { kind: 'emitter', x: 0, y: 1, dir: 'E' },
          { kind: 'detector', id: 'east_port', x: 8, y: 4, targetIntensity: 0.5 },
          { kind: 'detector', id: 'south_port', x: 5, y: 6, targetIntensity: 0.5 },
        ],
      };
      const pieces: PlacedPiece[] = [
        { kind: 'splitter_backslash', x: 2, y: 1 },
        { kind: 'mirror_backslash', x: 5, y: 1 },
        { kind: 'mirror_backslash', x: 2, y: 4 },
        { kind: 'energy_shifter', x: 3, y: 4 }, // lower arm becomes E2; upper arm stays E1
        { kind: 'splitter_backslash', x: 5, y: 4 },
      ];

      const res = solveBoard(board, pieces);
      // Because E1 and E2 do not interfere, both output ports receive |A_E1|^2 + |A_E2|^2 = 0.25 + 0.25 = 0.50
      expect(res.detectors['east_port']?.receivedIntensity).toBeCloseTo(0.5, 10);
      expect(res.detectors['south_port']?.receivedIntensity).toBeCloseTo(0.5, 10);
      expect(res.allDetectorsSatisfied).toBe(true);
      expect(res.interferenceEvents).toHaveLength(0);

      const eastHits = res.detectors['east_port']?.hits ?? [];
      const southHits = res.detectors['south_port']?.hits ?? [];
      expect(eastHits).toHaveLength(2);
      expect(southHits).toHaveLength(2);
      expect(eastHits.map((h) => h.energy).sort()).toEqual([1, 2]);
      expect(southHits.map((h) => h.energy).sort()).toEqual([1, 2]);
      expect(eastHits[0]?.intensity).toBeCloseTo(0.25, 10);
      expect(eastHits[1]?.intensity).toBeCloseTo(0.25, 10);
    });
  });

  describe('intensity_gate (fixed threshold filter)', () => {
    it('blocks a split half-intensity beam (0.50 < 0.75) and opens for constructive interference (1.00 >= 0.75)', () => {
      const splitBoard: BoardConfig = {
        cells: [
          { kind: 'emitter', x: 0, y: 3, dir: 'E' },
          { kind: 'intensity_gate', x: 5, y: 3, threshold: 0.75 },
          { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.4 },
        ],
      };
      const blocked = solveBoard(splitBoard, [
        { kind: 'splitter_backslash', x: 2, y: 3 },
      ]);
      expect(blocked.detectors['d1']?.receivedIntensity).toBe(0);
      expect(blocked.gateEvents).toHaveLength(1);
      expect(blocked.gateEvents[0]?.opened).toBe(false);
      expect(blocked.gateEvents[0]?.totalIntensity).toBeCloseTo(0.5, 10);

      const mzBoard: BoardConfig = {
        cells: [
          { kind: 'emitter', x: 0, y: 1, dir: 'E' },
          { kind: 'intensity_gate', x: 7, y: 4, threshold: 0.75 },
          { kind: 'detector', id: 'd_out', x: 9, y: 4, targetIntensity: 0.99 },
        ],
      };
      const mzPieces: PlacedPiece[] = [
        { kind: 'splitter_backslash', x: 2, y: 1 },
        { kind: 'mirror_backslash', x: 5, y: 1 },
        { kind: 'mirror_backslash', x: 2, y: 4 },
        { kind: 'splitter_backslash', x: 5, y: 4 },
      ];
      const opened = solveBoard(mzBoard, mzPieces);
      expect(opened.detectors['d_out']?.receivedIntensity).toBeCloseTo(1.0, 10);
      expect(opened.allDetectorsSatisfied).toBe(true);
      expect(opened.gateEvents[0]?.opened).toBe(true);
    });

    it('opens cleanly at exact boundary (0.50 >= 0.50) despite floating-point √2 rounding', () => {
      const board: BoardConfig = {
        cells: [
          { kind: 'emitter', x: 0, y: 3, dir: 'E' },
          { kind: 'intensity_gate', x: 5, y: 3, threshold: 0.5 },
          { kind: 'detector', id: 'd1', x: 8, y: 3, targetIntensity: 0.5 },
        ],
      };
      const res = solveBoard(board, [{ kind: 'splitter_backslash', x: 2, y: 3 }]);
      expect(res.gateEvents[0]?.opened).toBe(true);
      expect(res.detectors['d1']?.receivedIntensity).toBeCloseTo(0.5, 10);
      expect(res.allDetectorsSatisfied).toBe(true);
    });
  });

  describe('observer (quantum decoherence via unique path tags)', () => {
    it('destroys Mach-Zehnder interference and sums intensities classically |A1|^2 + |A2|^2 = 0.50 on both ports', () => {
      const board: BoardConfig = {
        cells: [
          { kind: 'emitter', x: 0, y: 1, dir: 'E' },
          { kind: 'detector', id: 'east_port', x: 8, y: 4, targetIntensity: 0.5 },
          { kind: 'detector', id: 'south_port', x: 5, y: 6, targetIntensity: 0.5 },
        ],
      };
      const pieces: PlacedPiece[] = [
        { kind: 'splitter_backslash', x: 2, y: 1 },
        { kind: 'mirror_backslash', x: 5, y: 1 },
        { kind: 'mirror_backslash', x: 2, y: 4 },
        { kind: 'observer', x: 3, y: 4 },
        { kind: 'splitter_backslash', x: 5, y: 4 },
      ];

      const res = solveBoard(board, pieces);
      expect(res.detectors['east_port']?.receivedIntensity).toBeCloseTo(0.5, 10);
      expect(res.detectors['south_port']?.receivedIntensity).toBeCloseTo(0.5, 10);
      expect(res.allDetectorsSatisfied).toBe(true);

      const southHits = res.detectors['south_port']?.hits ?? [];
      expect(southHits).toHaveLength(2);
      expect(southHits.map((h) => h.tag).sort()).toEqual(['', 'obs:3,4']);
      expect(southHits[0]?.intensity).toBeCloseTo(0.25, 10);
      expect(southHits[1]?.intensity).toBeCloseTo(0.25, 10);

      expect(res.interferenceEvents).toHaveLength(0);
      expect(res.observerEvents).toHaveLength(1);
    });

    it('keeps two different observers mutually incoherent (distinct tags)', () => {
      const board: BoardConfig = {
        cells: [
          { kind: 'emitter', x: 0, y: 1, dir: 'E' },
          { kind: 'detector', id: 'east_port', x: 8, y: 4, targetIntensity: 0.5 },
          { kind: 'detector', id: 'south_port', x: 5, y: 6, targetIntensity: 0.5 },
        ],
      };
      const pieces: PlacedPiece[] = [
        { kind: 'splitter_backslash', x: 2, y: 1 },
        { kind: 'observer', x: 4, y: 1, id: 'obs_upper' },
        { kind: 'mirror_backslash', x: 5, y: 1 },
        { kind: 'mirror_backslash', x: 2, y: 4 },
        { kind: 'observer', x: 3, y: 4, id: 'obs_lower' },
        { kind: 'splitter_backslash', x: 5, y: 4 },
      ];

      const res = solveBoard(board, pieces);
      expect(res.detectors['east_port']?.receivedIntensity).toBeCloseTo(0.5, 10);
      expect(res.detectors['south_port']?.receivedIntensity).toBeCloseTo(0.5, 10);
      expect(res.allDetectorsSatisfied).toBe(true);
    });

    it('integrates with intensity_gate: decohered 0.50 sum blocks gate(0.75) but opens gate(0.45)', () => {
      const makeBoard = (threshold: number): BoardConfig => ({
        cells: [
          { kind: 'emitter', x: 0, y: 1, dir: 'E' },
          { kind: 'intensity_gate', x: 7, y: 4, threshold },
          { kind: 'detector', id: 'd_out', x: 9, y: 4, targetIntensity: 0.45 },
        ],
      });
      const pieces: PlacedPiece[] = [
        { kind: 'splitter_backslash', x: 2, y: 1 },
        { kind: 'mirror_backslash', x: 5, y: 1 },
        { kind: 'mirror_backslash', x: 2, y: 4 },
        { kind: 'observer', x: 3, y: 4 },
        { kind: 'splitter_backslash', x: 5, y: 4 },
      ];

      const highGate = solveBoard(makeBoard(0.75), pieces);
      expect(highGate.gateEvents[0]?.opened).toBe(false);
      expect(highGate.detectors['d_out']?.receivedIntensity).toBe(0);

      const lowGate = solveBoard(makeBoard(0.45), pieces);
      expect(lowGate.gateEvents[0]?.opened).toBe(true);
      expect(lowGate.detectors['d_out']?.receivedIntensity).toBeCloseTo(0.5, 10);
      expect(lowGate.allDetectorsSatisfied).toBe(true);
    });

    it('does NOT inhibit resonant barrier tunneling (decoherence only per spec)', () => {
      const board: BoardConfig = {
        cells: [
          { kind: 'emitter', x: 0, y: 3, dir: 'E' },
          { kind: 'high_barrier', x: 6, y: 3 },
          { kind: 'detector', id: 'd1', x: 9, y: 3, targetIntensity: 0.99 },
        ],
      };
      const pieces: PlacedPiece[] = [
        { kind: 'observer', x: 2, y: 3 },
        { kind: 'barrier_plate_v', x: 4, y: 3 }, // gap at (5,3), high_barrier at (6,3)
      ];

      const res = solveBoard(board, pieces);
      expect(res.detectors['d1']?.receivedIntensity).toBeCloseTo(1.0, 10);
      expect(res.detectors['d1']?.hits[0]?.tag).toBe('obs:2,3');
      expect(res.standingWaves).toHaveLength(1);
      expect(res.standingWaves[0]?.tag).toBe('obs:2,3');
      expect(res.allDetectorsSatisfied).toBe(true);
    });
  });
});
