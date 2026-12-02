import {
  addComplex,
  COMPLEX_ONE,
  COMPLEX_ZERO,
  complexIntensity,
  negateComplex,
  tunnelReflectAmp,
  tunnelTransmitAmp,
  type Complex,
} from './complex';
import {
  COHERENT_TAG,
  DEFAULT_DARK_MAX_INTENSITY,
  DEFAULT_INTENSITY_GATE_THRESHOLD,
  FLOAT_EPS,
  GRID_COLS,
  GRID_ROWS,
  INTENSITY_CUTOFF,
  MAX_TICKS,
} from './constants';
import { checkResonance, type ResonanceGridView } from './resonance';
import {
  cellKey,
  DIR_DELTA,
  isInBounds,
  reflectDir,
  type BoardConfig,
  type CoherenceTag,
  type Coord,
  type DetectorHit,
  type DetectorResult,
  type Dir,
  type GateEvent,
  type InterferenceEvent,
  type InterferenceKind,
  type ObserverEvent,
  type PlacedFixedCell,
  type PlacedPiece,
  type SegmentKind,
  type SolveResult,
  type StandingWaveEvent,
  type WaveSegment,
} from './types';

interface WavePacket {
  readonly x: number;
  readonly y: number;
  readonly dir: Dir;
  readonly amp: Complex;
  readonly tag: CoherenceTag;
  readonly justEmitted: boolean;
  readonly tunneledIntoBarrier: boolean;
}

interface RawSegment {
  readonly from: Coord;
  readonly to: Coord;
  readonly dir: Dir;
  readonly tick: number;
  readonly amp: Complex;
  readonly tag: CoherenceTag;
  readonly kind: SegmentKind;
}

interface MutableDetector {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly kind: 'detector' | 'dark_detector';
  readonly threshold: number;
  receivedIntensity: number;
  readonly hits: DetectorHit[];
}

function appendObserverTag(currentTag: CoherenceTag, observerId: string): CoherenceTag {
  return currentTag === COHERENT_TAG ? observerId : `${currentTag}>${observerId}`;
}

function classifyInterference(
  inputIntensities: readonly number[],
  outputIntensity: number,
): InterferenceKind {
  const classicalSum = inputIntensities.reduce((acc, v) => acc + v, 0);
  if (outputIntensity < INTENSITY_CUTOFF || outputIntensity < classicalSum - 1e-4) {
    return 'destructive';
  }
  if (outputIntensity > classicalSum + 1e-4) {
    return 'constructive';
  }
  return 'partial';
}

/**
 * Pure, deterministic tick-based quantum wave-packet solver.
 *
 * Implements prototype physics rules:
 * - Normal mirror (`/` `\`): 100% reflection with phase π inversion (-re, -im)
 * - Tunnel mirror (`/` `\`): transmit amp/√2, reflect i*amp/√2
 * - Resonance plate (`res_v` / `res_h`): perpendicular + 1-tile empty gap + thick_barrier
 *   -> 1-tick 100% transmission to thick_barrier (2 tiles ahead) + standing wave in gap; else block
 * - Phase shifter: 100% transmission with phase π inversion (-re, -im)
 * - Intensity gate: fixed threshold gate opening iff simultaneous total intensity >= threshold
 * - Quantum observer: tags wave with unique observer path ID so distinct tags add incoherently
 *   (|A1|^2 + |A2|^2) without breaking resonance tunneling
 */
export function solveBoard(
  board: BoardConfig,
  placedPieces: readonly PlacedPiece[] = [],
): SolveResult {
  const cols = board.cols ?? GRID_COLS;
  const rows = board.rows ?? GRID_ROWS;
  const maxTicks = board.maxTicks ?? MAX_TICKS;

  const fixedCells = new Map<string, PlacedFixedCell>();
  const detectorsByKey = new Map<string, MutableDetector>();
  const initialFrontier: WavePacket[] = [];

  for (const cell of board.cells) {
    if (!isInBounds(cell.x, cell.y, cols, rows)) {
      continue;
    }
    const key = cellKey(cell.x, cell.y);
    fixedCells.set(key, cell);

    if (cell.kind === 'emitter') {
      const initialAmp = cell.amp ?? COMPLEX_ONE;
      if (complexIntensity(initialAmp) >= INTENSITY_CUTOFF) {
        initialFrontier.push({
          x: cell.x,
          y: cell.y,
          dir: cell.dir,
          amp: initialAmp,
          tag: COHERENT_TAG,
          justEmitted: true,
          tunneledIntoBarrier: false,
        });
      }
    } else if (cell.kind === 'detector') {
      detectorsByKey.set(key, {
        id: cell.id,
        x: cell.x,
        y: cell.y,
        kind: 'detector',
        threshold: cell.targetIntensity,
        receivedIntensity: 0,
        hits: [],
      });
    } else if (cell.kind === 'dark_detector') {
      detectorsByKey.set(key, {
        id: cell.id,
        x: cell.x,
        y: cell.y,
        kind: 'dark_detector',
        threshold: cell.maxIntensity ?? DEFAULT_DARK_MAX_INTENSITY,
        receivedIntensity: 0,
        hits: [],
      });
    }
  }

  const pieces = new Map<string, PlacedPiece>();
  for (const piece of board.fixedPieces ?? []) {
    if (isInBounds(piece.x, piece.y, cols, rows)) {
      pieces.set(cellKey(piece.x, piece.y), { ...piece, fixed: true });
    }
  }
  for (const piece of placedPieces) {
    if (!isInBounds(piece.x, piece.y, cols, rows)) {
      continue;
    }
    const key = cellKey(piece.x, piece.y);
    // Do not overwrite fixed board structures or fixed pieces.
    if (!fixedCells.has(key) && !pieces.has(key)) {
      pieces.set(key, piece);
    }
  }

  const gridView: ResonanceGridView = { cols, rows, fixedCells, pieces };

  const segments: WaveSegment[] = [];
  const standingWaves: StandingWaveEvent[] = [];
  const interferenceEvents: InterferenceEvent[] = [];
  const gateEvents: GateEvent[] = [];
  const observerEvents: ObserverEvent[] = [];
  const activatedCavities = new Set<string>();

  let frontier = initialFrontier;
  let ticksSimulated = 0;

  for (let tick = 0; tick < maxTicks && frontier.length > 0; tick++) {
    ticksSimulated = tick + 1;

    // 1. Pre-evaluate all intensity gates active on this tick.
    const gateTotals = new Map<string, number>();
    for (const packet of frontier) {
      if (packet.justEmitted || packet.tunneledIntoBarrier) {
        continue;
      }
      const key = cellKey(packet.x, packet.y);
      const fixed = fixedCells.get(key);
      if (fixed && fixed.kind === 'intensity_gate') {
        if (!fixed.allowedDirs || fixed.allowedDirs.includes(packet.dir)) {
          const prev = gateTotals.get(key) ?? 0;
          gateTotals.set(key, prev + complexIntensity(packet.amp));
        }
      }
    }

    const gateOpenStatus = new Map<string, boolean>();
    for (const [key, totalIntensity] of gateTotals.entries()) {
      const fixed = fixedCells.get(key);
      if (fixed && fixed.kind === 'intensity_gate') {
        const threshold = fixed.threshold ?? DEFAULT_INTENSITY_GATE_THRESHOLD;
        const opened = totalIntensity + FLOAT_EPS >= threshold;
        gateOpenStatus.set(key, opened);
        gateEvents.push({
          x: fixed.x,
          y: fixed.y,
          tick,
          opened,
          totalIntensity,
          threshold,
        });
      }
    }

    // 2. Step every wave packet in the current frontier.
    const rawSegments: RawSegment[] = [];
    const nextCandidates: WavePacket[] = [];

    const emitStep = (
      fromX: number,
      fromY: number,
      toX: number,
      toY: number,
      dir: Dir,
      amp: Complex,
      tag: CoherenceTag,
      kind: SegmentKind,
      tunneledIntoBarrier: boolean,
    ): void => {
      if (!isInBounds(toX, toY, cols, rows)) {
        return;
      }
      rawSegments.push({
        from: { x: fromX, y: fromY },
        to: { x: toX, y: toY },
        dir,
        tick,
        amp,
        tag,
        kind,
      });
      nextCandidates.push({
        x: toX,
        y: toY,
        dir,
        amp,
        tag,
        justEmitted: false,
        tunneledIntoBarrier,
      });
    };

    const emitNormalStep = (
      x: number,
      y: number,
      dir: Dir,
      amp: Complex,
      tag: CoherenceTag,
    ): void => {
      const d = DIR_DELTA[dir];
      emitStep(x, y, x + d.x, y + d.y, dir, amp, tag, 'normal', false);
    };

    for (const packet of frontier) {
      const { x, y, dir, amp, tag } = packet;

      if (packet.justEmitted || packet.tunneledIntoBarrier) {
        emitNormalStep(x, y, dir, amp, tag);
        continue;
      }

      const key = cellKey(x, y);
      const fixed = fixedCells.get(key);

      if (fixed) {
        switch (fixed.kind) {
          case 'wall':
          case 'thick_barrier':
          case 'emitter':
            // Solid housing / wall / unresonated thick barrier blocks the wave.
            continue;
          case 'detector':
          case 'dark_detector': {
            const det = detectorsByKey.get(key);
            if (det) {
              const hitIntensity = complexIntensity(amp);
              det.receivedIntensity += hitIntensity;
              det.hits.push({
                tick,
                dir,
                amp,
                intensity: hitIntensity,
                tag,
              });
            }
            continue;
          }
          case 'intensity_gate': {
            const dirAllowed =
              !fixed.allowedDirs || fixed.allowedDirs.includes(dir);
            if (dirAllowed && gateOpenStatus.get(key) === true) {
              emitNormalStep(x, y, dir, amp, tag);
            }
            continue;
          }
        }
      }

      const piece = pieces.get(key);
      if (!piece) {
        emitNormalStep(x, y, dir, amp, tag);
        continue;
      }

      switch (piece.kind) {
        case 'mirror_slash': {
          const nextDir = reflectDir(dir, 'slash');
          emitNormalStep(x, y, nextDir, negateComplex(amp), tag);
          break;
        }
        case 'mirror_backslash': {
          const nextDir = reflectDir(dir, 'backslash');
          emitNormalStep(x, y, nextDir, negateComplex(amp), tag);
          break;
        }
        case 'splitter_slash': {
          const reflectD = reflectDir(dir, 'slash');
          emitNormalStep(x, y, dir, tunnelTransmitAmp(amp), tag);
          emitNormalStep(x, y, reflectD, tunnelReflectAmp(amp), tag);
          break;
        }
        case 'splitter_backslash': {
          const reflectD = reflectDir(dir, 'backslash');
          emitNormalStep(x, y, dir, tunnelTransmitAmp(amp), tag);
          emitNormalStep(x, y, reflectD, tunnelReflectAmp(amp), tag);
          break;
        }
        case 'res_v':
        case 'res_h': {
          const res = checkResonance(gridView, x, y, dir, piece.kind);
          if (res.valid) {
            const intensity = complexIntensity(amp);
            standingWaves.push({
              x: res.gapCoord.x,
              y: res.gapCoord.y,
              orientation: res.orientation,
              tick,
              amp,
              intensity,
              tag,
              plateCoord: { x, y },
              barrierCoord: res.barrierCoord,
            });
            activatedCavities.add(
              `${x},${y}->${res.barrierCoord.x},${res.barrierCoord.y}`,
            );
            emitStep(
              x,
              y,
              res.barrierCoord.x,
              res.barrierCoord.y,
              dir,
              amp,
              tag,
              'tunnel',
              true,
            );
          }
          // If resonance condition fails, wave is blocked.
          break;
        }
        case 'phase_shifter': {
          emitNormalStep(x, y, dir, negateComplex(amp), tag);
          break;
        }
        case 'observer': {
          const observerId = piece.id ?? `obs:${x},${y}`;
          const nextTag = appendObserverTag(tag, observerId);
          observerEvents.push({
            x,
            y,
            tick,
            observerId,
            inputTag: tag,
            outputTag: nextTag,
            intensity: complexIntensity(amp),
          });
          emitNormalStep(x, y, dir, amp, nextTag);
          break;
        }
      }
    }

    // 3. Merge overlapping segments on this tick by (from, to, dir, tag, kind).
    const segmentGroups = new Map<string, { base: RawSegment; amp: Complex }>();
    for (const seg of rawSegments) {
      const segKey = `${seg.from.x},${seg.from.y}->${seg.to.x},${seg.to.y}|${seg.dir}|${seg.tag}|${seg.kind}`;
      const existing = segmentGroups.get(segKey);
      if (existing) {
        existing.amp = addComplex(existing.amp, seg.amp);
      } else {
        segmentGroups.set(segKey, { base: seg, amp: seg.amp });
      }
    }
    for (const { base, amp } of segmentGroups.values()) {
      const intensity = complexIntensity(amp);
      if (intensity >= INTENSITY_CUTOFF) {
        segments.push({
          from: base.from,
          to: base.to,
          dir: base.dir,
          tick: base.tick,
          amp,
          intensity,
          tag: base.tag,
          kind: base.kind,
        });
      }
    }

    // 4. Merge next-tick wave packets by (x, y, dir, tag, tunneledIntoBarrier).
    const packetGroups = new Map<
      string,
      {
        sample: WavePacket;
        sumAmp: Complex;
        inputIntensities: number[];
      }
    >();

    for (const cand of nextCandidates) {
      const pKey = `${cand.x},${cand.y}|${cand.dir}|${cand.tag}|${cand.tunneledIntoBarrier ? 1 : 0}`;
      const existing = packetGroups.get(pKey);
      if (existing) {
        existing.sumAmp = addComplex(existing.sumAmp, cand.amp);
        existing.inputIntensities.push(complexIntensity(cand.amp));
      } else {
        packetGroups.set(pKey, {
          sample: cand,
          sumAmp: addComplex(COMPLEX_ZERO, cand.amp),
          inputIntensities: [complexIntensity(cand.amp)],
        });
      }
    }

    const nextFrontier: WavePacket[] = [];
    for (const group of packetGroups.values()) {
      const outIntensity = complexIntensity(group.sumAmp);
      if (group.inputIntensities.length >= 2) {
        interferenceEvents.push({
          x: group.sample.x,
          y: group.sample.y,
          dir: group.sample.dir,
          tick: tick + 1,
          tag: group.sample.tag,
          kind: classifyInterference(group.inputIntensities, outIntensity),
          inputIntensities: group.inputIntensities,
          outputIntensity: outIntensity,
          outputAmp: group.sumAmp,
        });
      }

      if (outIntensity >= INTENSITY_CUTOFF) {
        nextFrontier.push({
          x: group.sample.x,
          y: group.sample.y,
          dir: group.sample.dir,
          amp: group.sumAmp,
          tag: group.sample.tag,
          justEmitted: false,
          tunneledIntoBarrier: group.sample.tunneledIntoBarrier,
        });
      }
    }

    frontier = nextFrontier;
  }

  // Drain any packets arriving directly on a detector at tick === maxTicks.
  let remainingNonDetector = false;
  for (const packet of frontier) {
    const key = cellKey(packet.x, packet.y);
    const det = detectorsByKey.get(key);
    if (det && !packet.justEmitted && !packet.tunneledIntoBarrier) {
      const hitIntensity = complexIntensity(packet.amp);
      det.receivedIntensity += hitIntensity;
      det.hits.push({
        tick: maxTicks,
        dir: packet.dir,
        amp: packet.amp,
        intensity: hitIntensity,
        tag: packet.tag,
      });
    } else {
      remainingNonDetector = true;
    }
  }

  const detectors: Record<string, DetectorResult> = {};
  const detectorList: DetectorResult[] = [];
  for (const det of detectorsByKey.values()) {
    const satisfied =
      det.kind === 'detector'
        ? det.receivedIntensity + FLOAT_EPS >= det.threshold
        : det.receivedIntensity - FLOAT_EPS <= det.threshold;
    const result: DetectorResult = {
      id: det.id,
      x: det.x,
      y: det.y,
      kind: det.kind,
      receivedIntensity: det.receivedIntensity,
      threshold: det.threshold,
      satisfied,
      hits: det.hits,
    };
    detectors[det.id] = result;
    detectorList.push(result);
  }

  const allDetectorsSatisfied =
    detectorList.length > 0 && detectorList.every((d) => d.satisfied);

  return {
    cols,
    rows,
    segments,
    standingWaves,
    interferenceEvents,
    gateEvents,
    observerEvents,
    detectors,
    allDetectorsSatisfied,
    ticksSimulated,
    truncatedByMaxTicks: remainingNonDetector,
    resonanceCount: activatedCavities.size,
  };
}
