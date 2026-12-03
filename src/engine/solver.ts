import {
  addComplex,
  COMPLEX_ONE,
  COMPLEX_ZERO,
  complexIntensity,
  mulIComplex,
  negateComplex,
  rotatePhaseComplex,
  scaleComplex,
  tunnelReflectAmp,
  tunnelTransmitAmp,
  type Complex,
} from './complex';
import {
  BARRIER_REFLECT_AMP,
  BARRIER_TRANSMIT_AMP,
  COHERENT_TAG,
  DEFAULT_DARK_MAX_INTENSITY,
  DEFAULT_ENERGY,
  DEFAULT_INTENSITY_GATE_THRESHOLD,
  FLOAT_EPS,
  GRID_COLS,
  GRID_ROWS,
  INTENSITY_CUTOFF,
  MAX_TICKS,
  type EnergyLevel,
} from './constants';
import {
  checkResonance,
  getPerpendicularBarrierTier,
  type BarrierTier,
  type ResonanceGridView,
} from './resonance';
import {
  cellKey,
  DIR_DELTA,
  isInBounds,
  oppositeDir,
  reflectDir,
  type BoardConfig,
  type CoherenceTag,
  type Coord,
  type DetectorHit,
  type DetectorResult,
  type Dir,
  type EnergyShiftEvent,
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
  readonly energy: EnergyLevel;
  readonly tag: CoherenceTag;
  readonly justEmitted: boolean;
  readonly tunneledIntoBarrier: boolean;
}

interface RawSegment {
  readonly from: Coord;
  readonly to: Coord;
  readonly dir: Dir;
  readonly tick: number;
  readonly durationTicks: number;
  readonly amp: Complex;
  readonly energy: EnergyLevel;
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
 * Pure, deterministic tick-based quantum wave-packet solver (v2).
 *
 * Physics rules:
 * - Energy states E1 (k1 = π/2) and E2 (k2 = 3π/4); distinct energies add incoherently (|A_E1|^2 + |A_E2|^2)
 * - Normal mirror (`/` `\`): 100% reflection with phase π inversion (-re, -im)
 * - Half mirror (`/` `\`): transmit amp/√2, reflect i*amp/√2
 * - Phase shifter: `phase_pi` (-re, -im) and `phase_half_pi` (-im, +re)
 * - Energy shifter: toggles E1 <-> E2 at 100% transmission
 * - Unified potential barriers (`barrier` / `high_barrier` / `barrier_plate_v` / `barrier_plate_h`):
 *   - First checks double-barrier resonance over L ∈ {1, 2, 3} via Φ = 2*k_E*L + 2*ΣΔφ_cavity + π (mod 2π).
 *     If Φ ≡ 0 (mod 2π), 100% resonant transmission (0% reflection) + standing waves across all L cavity cells.
 *   - Otherwise applies single-barrier tunneling/reflection conserving T + R = 1:
 *     - Standard barrier (`barrier` / `barrier_plate_*`): E1 -> 25% T + 75% R(-amp); E2 -> 100% T
 *     - High barrier (`high_barrier`): E1 -> 0% T + 100% R(-amp); E2 -> 25% T + 75% R(-amp)
 * - Reflected waves returning into an emitter housing are absorbed cleanly.
 * - Intensity gate: fixed threshold gate opening iff simultaneous total intensity >= threshold
 * - Quantum observer: tags wave with unique observer path ID so distinct tags add incoherently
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
          energy: cell.energy ?? DEFAULT_ENERGY,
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
  const energyShiftEvents: EnergyShiftEvent[] = [];
  const activatedCavities = new Set<string>();

  let frontier = initialFrontier;
  const delayedArrivals = new Map<number, WavePacket[]>();
  let remainingDelayedCount = 0;
  let ticksSimulated = 0;

  for (
    let tick = 0;
    tick < maxTicks && (frontier.length > 0 || remainingDelayedCount > 0);
    tick++
  ) {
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
      energy: EnergyLevel,
      tag: CoherenceTag,
      kind: SegmentKind,
      tunneledIntoBarrier: boolean,
      durationTicks = 1,
    ): void => {
      if (!isInBounds(toX, toY, cols, rows)) {
        return;
      }
      rawSegments.push({
        from: { x: fromX, y: fromY },
        to: { x: toX, y: toY },
        dir,
        tick,
        durationTicks,
        amp,
        energy,
        tag,
        kind,
      });
      const nextPacket: WavePacket = {
        x: toX,
        y: toY,
        dir,
        amp,
        energy,
        tag,
        justEmitted: false,
        tunneledIntoBarrier,
      };
      if (durationTicks <= 1) {
        nextCandidates.push(nextPacket);
      } else {
        const arrivalTick = tick + durationTicks;
        const bucket = delayedArrivals.get(arrivalTick);
        if (bucket) {
          bucket.push(nextPacket);
        } else {
          delayedArrivals.set(arrivalTick, [nextPacket]);
        }
        remainingDelayedCount++;
      }
    };

    const emitNormalStep = (
      x: number,
      y: number,
      dir: Dir,
      amp: Complex,
      energy: EnergyLevel,
      tag: CoherenceTag,
    ): void => {
      const d = DIR_DELTA[dir];
      emitStep(x, y, x + d.x, y + d.y, dir, amp, energy, tag, 'normal', false, 1);
    };

    const handleBarrierInteraction = (
      x: number,
      y: number,
      dir: Dir,
      amp: Complex,
      energy: EnergyLevel,
      tag: CoherenceTag,
      tier: BarrierTier,
    ): void => {
      // First check double-barrier round-trip phase resonance across L ∈ {1, 2, 3}.
      const res = checkResonance(gridView, x, y, dir, energy);
      if (res.valid) {
        const outAmp = rotatePhaseComplex(amp, res.singlePassPhaseDelta);
        const intensity = complexIntensity(amp);
        for (const cavCoord of res.cavityCoords) {
          standingWaves.push({
            x: cavCoord.x,
            y: cavCoord.y,
            orientation: res.orientation,
            tick,
            amp,
            intensity,
            energy,
            tag,
            plateCoord: { x, y },
            barrierCoord: res.barrierCoord,
            cavityLength: res.cavityLength,
          });
        }
        activatedCavities.add(
          `${x},${y}->${res.barrierCoord.x},${res.barrierCoord.y}`,
        );
        emitStep(
          x,
          y,
          res.barrierCoord.x,
          res.barrierCoord.y,
          dir,
          outAmp,
          energy,
          tag,
          'tunnel',
          true,
          res.cavityLength + 1,
        );
        return;
      }

      // Non-resonant fallback: apply single-barrier tunneling + reflection (T + R = 1).
      const revDir = oppositeDir(dir);
      if (tier === 'standard') {
        if (energy === 2) {
          // E2 > V -> 100% transmission, 0% reflection
          emitNormalStep(x, y, dir, amp, energy, tag);
        } else {
          // E1 -> 25% T (0.5 * amp) + 75% R (√0.75 * -amp)
          emitNormalStep(
            x,
            y,
            dir,
            scaleComplex(amp, BARRIER_TRANSMIT_AMP),
            energy,
            tag,
          );
          emitNormalStep(
            x,
            y,
            revDir,
            scaleComplex(negateComplex(amp), BARRIER_REFLECT_AMP),
            energy,
            tag,
          );
        }
      } else {
        // High barrier (`high_barrier`)
        if (energy === 1) {
          // E1 -> 0% T + 100% R (-amp)
          emitNormalStep(x, y, revDir, negateComplex(amp), energy, tag);
        } else {
          // E2 -> 25% T (0.5 * amp) + 75% R (√0.75 * -amp)
          emitNormalStep(
            x,
            y,
            dir,
            scaleComplex(amp, BARRIER_TRANSMIT_AMP),
            energy,
            tag,
          );
          emitNormalStep(
            x,
            y,
            revDir,
            scaleComplex(negateComplex(amp), BARRIER_REFLECT_AMP),
            energy,
            tag,
          );
        }
      }
    };

    for (const packet of frontier) {
      const { x, y, dir, amp, energy, tag } = packet;

      if (packet.justEmitted || packet.tunneledIntoBarrier) {
        emitNormalStep(x, y, dir, amp, energy, tag);
        continue;
      }

      const key = cellKey(x, y);
      const fixed = fixedCells.get(key);

      if (fixed) {
        switch (fixed.kind) {
          case 'wall':
          case 'emitter':
            // Solid wall or emitter housing absorbs incoming / reflected waves cleanly.
            continue;
          case 'barrier':
            handleBarrierInteraction(x, y, dir, amp, energy, tag, 'standard');
            continue;
          case 'high_barrier':
            handleBarrierInteraction(x, y, dir, amp, energy, tag, 'high');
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
                energy,
                tag,
              });
            }
            continue;
          }
          case 'intensity_gate': {
            const dirAllowed =
              !fixed.allowedDirs || fixed.allowedDirs.includes(dir);
            if (dirAllowed && gateOpenStatus.get(key) === true) {
              emitNormalStep(x, y, dir, amp, energy, tag);
            }
            continue;
          }
        }
      }

      const piece = pieces.get(key);
      if (!piece) {
        emitNormalStep(x, y, dir, amp, energy, tag);
        continue;
      }

      switch (piece.kind) {
        case 'mirror_slash': {
          const nextDir = reflectDir(dir, 'slash');
          emitNormalStep(x, y, nextDir, negateComplex(amp), energy, tag);
          break;
        }
        case 'mirror_backslash': {
          const nextDir = reflectDir(dir, 'backslash');
          emitNormalStep(x, y, nextDir, negateComplex(amp), energy, tag);
          break;
        }
        case 'splitter_slash': {
          const reflectD = reflectDir(dir, 'slash');
          emitNormalStep(x, y, dir, tunnelTransmitAmp(amp), energy, tag);
          emitNormalStep(x, y, reflectD, tunnelReflectAmp(amp), energy, tag);
          break;
        }
        case 'splitter_backslash': {
          const reflectD = reflectDir(dir, 'backslash');
          emitNormalStep(x, y, dir, tunnelTransmitAmp(amp), energy, tag);
          emitNormalStep(x, y, reflectD, tunnelReflectAmp(amp), energy, tag);
          break;
        }
        case 'barrier_plate_v':
        case 'barrier_plate_h': {
          const tier = getPerpendicularBarrierTier(gridView, x, y, dir);
          if (tier !== null) {
            handleBarrierInteraction(x, y, dir, amp, energy, tag, tier);
          } else {
            // Parallel incidence passes straight past a thin barrier plate.
            emitNormalStep(x, y, dir, amp, energy, tag);
          }
          break;
        }
        case 'phase_pi': {
          emitNormalStep(x, y, dir, negateComplex(amp), energy, tag);
          break;
        }
        case 'phase_half_pi': {
          emitNormalStep(x, y, dir, mulIComplex(amp), energy, tag);
          break;
        }
        case 'energy_shifter': {
          const nextEnergy: EnergyLevel = energy === 1 ? 2 : 1;
          energyShiftEvents.push({
            x,
            y,
            tick,
            fromEnergy: energy,
            toEnergy: nextEnergy,
            intensity: complexIntensity(amp),
          });
          emitNormalStep(x, y, dir, amp, nextEnergy, tag);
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
          emitNormalStep(x, y, dir, amp, energy, nextTag);
          break;
        }
      }
    }

    // 3. Merge overlapping segments on this tick by (from, to, dir, energy, tag, kind).
    const segmentGroups = new Map<string, { base: RawSegment; amp: Complex }>();
    for (const seg of rawSegments) {
      const segKey = `${seg.from.x},${seg.from.y}->${seg.to.x},${seg.to.y}|${seg.dir}|E${seg.energy}|${seg.tag}|${seg.kind}|${seg.durationTicks}`;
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
          durationTicks: base.durationTicks,
          amp,
          intensity,
          energy: base.energy,
          tag: base.tag,
          kind: base.kind,
        });
      }
    }

    // 4. Merge next-tick wave packets by (x, y, dir, energy, tag, tunneledIntoBarrier).
    const arrivingNextTick = delayedArrivals.get(tick + 1);
    if (arrivingNextTick) {
      nextCandidates.push(...arrivingNextTick);
      remainingDelayedCount -= arrivingNextTick.length;
      delayedArrivals.delete(tick + 1);
    }

    const packetGroups = new Map<
      string,
      {
        sample: WavePacket;
        sumAmp: Complex;
        inputIntensities: number[];
      }
    >();

    for (const cand of nextCandidates) {
      const pKey = `${cand.x},${cand.y}|${cand.dir}|E${cand.energy}|${cand.tag}|${cand.tunneledIntoBarrier ? 1 : 0}`;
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
          energy: group.sample.energy,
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
          energy: group.sample.energy,
          tag: group.sample.tag,
          justEmitted: false,
          tunneledIntoBarrier: group.sample.tunneledIntoBarrier,
        });
      }
    }

    frontier = nextFrontier;
  }

  // Drain any packets arriving directly on a detector at tick === maxTicks.
  let remainingNonDetector = remainingDelayedCount > 0;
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
        energy: packet.energy,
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
    energyShiftEvents,
    detectors,
    allDetectorsSatisfied,
    ticksSimulated,
    truncatedByMaxTicks: remainingNonDetector,
    resonanceCount: activatedCavities.size,
  };
}
