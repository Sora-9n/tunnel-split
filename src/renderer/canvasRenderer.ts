import {
  cellKey,
  checkResonance,
  COHERENT_TAG,
  complexPhase,
  FLOAT_EPS,
  GRID_COLS,
  GRID_ROWS,
  isInBounds,
  type Coord,
  type Dir,
  type EnergyLevel,
  type InterferenceEvent,
  type PlacedFixedCell,
  type PlacedPiece,
  type ResonanceGridView,
  type SolveResult,
  type StandingWaveEvent,
  type WaveSegment,
} from '../engine';
import { PALETTE } from '../styles/palette';
import { BoardStaticCache } from './boardCache';
import { EffectsPool } from './particles';
import { DECOHERENT_COLOR, phaseToNeonColor } from './phaseColor';
import {
  drawDarkDetector,
  drawDetector,
  drawEmitter,
  drawIntensityGate,
  drawPiece,
  drawPlacementCellHighlight,
  drawResonanceGuide,
  drawSelectedCellFrame,
  type DetectorVisualState,
  type GateVisualState,
} from './pieceDraw';
import type { BoardMetrics, RenderState } from './types';

const FONT_STACK =
  "ui-monospace, 'SFMono-Regular', 'Inter', 'Noto Sans JP', monospace";

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function formatPhaseLabel(rad: number): string {
  const twoPi = Math.PI * 2;
  let normalized = rad % twoPi;
  if (normalized < 0) {
    normalized += twoPi;
  }
  const quarter = Math.PI * 0.5;
  const nearestIdx = Math.round(normalized / quarter) % 4;
  const nearestRad = nearestIdx * quarter;
  const diff = Math.min(
    Math.abs(normalized - nearestRad),
    twoPi - Math.abs(normalized - nearestRad),
  );

  if (diff < 0.16) {
    switch (nearestIdx) {
      case 0:
        return '0';
      case 1:
        return 'π/2';
      case 2:
        return 'π';
      default:
        return '3π/2';
    }
  }
  const piRatio = normalized / Math.PI;
  return `${piRatio.toFixed(1)}π`;
}

function drawPillRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Rich HTML5 Canvas 2D renderer for TUNNEL SPLIT.
 * Minimal Dark & Neon Optical Lab aesthetic with always-on phase color shifting,
 * spatially phase-synchronized sine waves, Δφ=0 / Δφ=π interference markers,
 * amber-gold decoherent particle streams, and precision PHASE VIEW overlay.
 */
export class TunnelSplitRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly boardCache = new BoardStaticCache();
  private readonly effects = new EffectsPool();

  private cssWidth = 1;
  private cssHeight = 1;
  private metrics: BoardMetrics;

  private lastSolveResult: SolveResult | null = null;
  private lastPlayheadTick = -1;
  private readonly firedInterferenceIndices = new Set<number>();
  private readonly firedObserverIndices = new Set<number>();
  private readonly firedEnergyShiftIndices = new Set<number>();
  private readonly satisfiedDetectorIds = new Set<string>();
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    const initialW = Math.max(1, canvas.clientWidth || canvas.width || 640);
    const initialH = Math.max(1, canvas.clientHeight || canvas.height || 420);
    this.metrics = this.computeMetrics(
      initialW,
      initialH,
      this.getDevicePixelRatio(),
      GRID_COLS,
      GRID_ROWS,
    );
    this.resize(initialW, initialH);
  }

  public resize(cssWidth: number, cssHeight: number): void {
    if (this.disposed) {
      return;
    }
    const safeW = Math.max(1, Math.round(cssWidth));
    const safeH = Math.max(1, Math.round(cssHeight));
    const nextDpr = this.getDevicePixelRatio();

    this.cssWidth = safeW;
    this.cssHeight = safeH;

    const pixelW = Math.max(1, Math.round(safeW * nextDpr));
    const pixelH = Math.max(1, Math.round(safeH * nextDpr));
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
    }

    this.metrics = this.computeMetrics(
      safeW,
      safeH,
      nextDpr,
      this.metrics.cols,
      this.metrics.rows,
    );
  }

  public getCanvasLocalPoint(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  public getCellFromPoint(clientX: number, clientY: number): Coord | null {
    const { x, y } = this.getCanvasLocalPoint(clientX, clientY);
    const { originX, originY, cellSize, cols, rows } = this.metrics;
    if (cellSize <= 0) {
      return null;
    }
    const gx = Math.floor((x - originX) / cellSize);
    const gy = Math.floor((y - originY) / cellSize);
    if (!isInBounds(gx, gy, cols, rows)) {
      return null;
    }
    return { x: gx, y: gy };
  }

  public resetEffects(): void {
    this.effects.reset();
    this.firedInterferenceIndices.clear();
    this.firedObserverIndices.clear();
    this.firedEnergyShiftIndices.clear();
    this.satisfiedDetectorIds.clear();
    this.lastPlayheadTick = -1;
  }

  public dispose(): void {
    this.disposed = true;
    this.boardCache.dispose();
    this.resetEffects();
    this.lastSolveResult = null;
  }

  public render(state: RenderState, nowMs: number): void {
    if (this.disposed || !this.ctx) {
      return;
    }

    const cols = state.board.cols ?? GRID_COLS;
    const rows = state.board.rows ?? GRID_ROWS;

    const currentDpr = this.getDevicePixelRatio();
    if (
      this.metrics.cols !== cols ||
      this.metrics.rows !== rows ||
      this.metrics.dpr !== currentDpr
    ) {
      const pixelW = Math.max(1, Math.round(this.cssWidth * currentDpr));
      const pixelH = Math.max(1, Math.round(this.cssHeight * currentDpr));
      if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
        this.canvas.width = pixelW;
        this.canvas.height = pixelH;
      }
      this.metrics = this.computeMetrics(
        this.cssWidth,
        this.cssHeight,
        currentDpr,
        cols,
        rows,
      );
    }

    const ctx = this.ctx;
    const metrics = this.metrics;

    this.syncTransientEffects(state, nowMs);

    ctx.save();
    ctx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);

    // 1. Static cached dark optical bench
    this.boardCache.draw(ctx, state.board, metrics);

    const { fixedCells, pieces, gridView } = this.buildBoardMaps(state);

    // 2. Resonance cavity guides
    this.renderResonanceGuides(ctx, state, pieces, gridView, metrics, nowMs);

    // 3. Selection brackets & placement highlight
    if (state.selectedCell && isInBounds(state.selectedCell.x, state.selectedCell.y, cols, rows)) {
      const center = this.cellCenter(state.selectedCell.x, state.selectedCell.y);
      drawSelectedCellFrame(
        ctx,
        center.x,
        center.y,
        metrics.cellSize,
        nowMs,
        state.reducedMotion,
      );
    }

    if (state.dragPreview && state.dragPreview.hoverCell) {
      const hc = state.dragPreview.hoverCell;
      if (isInBounds(hc.x, hc.y, cols, rows)) {
        const center = this.cellCenter(hc.x, hc.y);
        drawPlacementCellHighlight(
          ctx,
          center.x,
          center.y,
          metrics.cellSize,
          state.dragPreview.valid,
        );
      }
    } else if (
      state.hoverPreview &&
      isInBounds(state.hoverPreview.x, state.hoverPreview.y, cols, rows)
    ) {
      const center = this.cellCenter(state.hoverPreview.x, state.hoverPreview.y);
      drawPlacementCellHighlight(
        ctx,
        center.x,
        center.y,
        metrics.cellSize,
        state.hoverPreview.valid,
      );
    }

    // 4. Active standing wave envelopes in 1-tile resonance cavities
    if (state.solveResult && state.playbackState !== 'idle') {
      this.renderStandingWaves(
        ctx,
        state.solveResult,
        state.playheadTick,
        metrics,
        nowMs,
        state.reducedMotion,
      );
    }

    // 5. Phase-colored coherent waves & amber-gold decoherent particle streams
    if (state.solveResult && state.playbackState !== 'idle') {
      this.renderWaveSegments(
        ctx,
        state.solveResult,
        state.playheadTick,
        metrics,
        nowMs,
        state.reducedMotion,
      );
    }

    // 6. Live fixed optical cells
    this.renderDynamicFixedCells(ctx, state, fixedCells, metrics, nowMs);

    // 7. Optical pieces
    this.renderPieces(ctx, state, pieces, metrics, nowMs);

    // 8. Hover / snap ghost
    this.renderPlacementGhost(ctx, state, metrics, nowMs);

    // 9. Neon interference flashes/ripples, dissipation mist & detector convergence particles
    this.effects.render(ctx, metrics, nowMs, state.reducedMotion);

    // 10. Always-on subtle interference diagnostic pills (Δφ=0 / Δφ=π)
    if (state.solveResult && state.playbackState !== 'idle') {
      this.renderInterferenceMarkers(ctx, state.solveResult, state.playheadTick, metrics);
    }

    // 11. Precision Analysis Mode (PHASE VIEW): phase angle pills & wavefront ticks
    if (state.phaseView && state.solveResult && state.playbackState !== 'idle') {
      this.renderPhaseOverlay(ctx, state.solveResult, state.playheadTick, metrics);
    }

    // 12. Lifted dragged piece
    if (state.dragPreview) {
      this.renderDraggedPiece(ctx, state.dragPreview, metrics, nowMs, state.reducedMotion);
    }

    ctx.restore();
  }

  private getDevicePixelRatio(): number {
    if (typeof window === 'undefined') {
      return 1;
    }
    return Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
  }

  private computeMetrics(
    cssWidth: number,
    cssHeight: number,
    dpr: number,
    cols: number,
    rows: number,
  ): BoardMetrics {
    const minDim = Math.min(cssWidth, cssHeight);
    const marginTop = Math.max(22, Math.min(34, Math.round(minDim * 0.06)));
    const marginLeft = Math.max(24, Math.min(36, Math.round(minDim * 0.062)));
    const padRight = Math.max(12, Math.min(22, Math.round(minDim * 0.032)));
    const padBottom = Math.max(12, Math.min(22, Math.round(minDim * 0.032)));

    const availW = Math.max(cols, cssWidth - marginLeft - padRight);
    const availH = Math.max(rows, cssHeight - marginTop - padBottom);

    const cellSize = Math.max(1, Math.floor(Math.min(availW / cols, availH / rows)));
    const boardWidth = cellSize * cols;
    const boardHeight = cellSize * rows;

    const totalW = marginLeft + boardWidth + padRight;
    const totalH = marginTop + boardHeight + padBottom;
    const offsetX = Math.floor((cssWidth - totalW) * 0.5);
    const offsetY = Math.floor((cssHeight - totalH) * 0.5);

    return {
      cssWidth,
      cssHeight,
      dpr,
      cols,
      rows,
      cellSize,
      originX: offsetX + marginLeft,
      originY: offsetY + marginTop,
      boardWidth,
      boardHeight,
      marginTop,
      marginLeft,
    };
  }

  private cellCenter(x: number, y: number): Coord {
    return {
      x: this.metrics.originX + (x + 0.5) * this.metrics.cellSize,
      y: this.metrics.originY + (y + 0.5) * this.metrics.cellSize,
    };
  }

  private buildBoardMaps(state: RenderState): {
    fixedCells: Map<string, PlacedFixedCell>;
    pieces: Map<string, PlacedPiece>;
    gridView: ResonanceGridView;
  } {
    const { cols, rows } = this.metrics;
    const fixedCells = new Map<string, PlacedFixedCell>();
    for (const cell of state.board.cells) {
      if (isInBounds(cell.x, cell.y, cols, rows)) {
        fixedCells.set(cellKey(cell.x, cell.y), cell);
      }
    }

    const pieces = new Map<string, PlacedPiece>();
    for (const piece of state.board.fixedPieces ?? []) {
      if (isInBounds(piece.x, piece.y, cols, rows)) {
        pieces.set(cellKey(piece.x, piece.y), { ...piece, fixed: true });
      }
    }
    for (const piece of state.placedPieces) {
      if (!isInBounds(piece.x, piece.y, cols, rows)) {
        continue;
      }
      const key = cellKey(piece.x, piece.y);
      if (!fixedCells.has(key) && !pieces.has(key)) {
        pieces.set(key, piece);
      }
    }

    let resonancePieces: ReadonlyMap<string, PlacedPiece> = pieces;
    if (state.dragPreview) {
      const dragKey = cellKey(state.dragPreview.from.x, state.dragPreview.from.y);
      if (pieces.has(dragKey)) {
        const cloned = new Map(pieces);
        cloned.delete(dragKey);
        resonancePieces = cloned;
      }
    }

    return {
      fixedCells,
      pieces,
      gridView: {
        cols,
        rows,
        fixedCells,
        pieces: resonancePieces,
      },
    };
  }

  private syncTransientEffects(state: RenderState, nowMs: number): void {
    if (
      state.solveResult !== this.lastSolveResult ||
      state.playbackState === 'idle' ||
      state.playheadTick + 0.001 < this.lastPlayheadTick
    ) {
      this.resetEffects();
      this.lastSolveResult = state.solveResult;
    }

    const solve = state.solveResult;
    if (!solve || state.playbackState === 'idle') {
      this.lastPlayheadTick = state.playheadTick;
      return;
    }

    const tick = state.playheadTick;

    // 1. Interference flashes & dissipation bursts
    for (let i = 0; i < solve.interferenceEvents.length; i++) {
      const ev = solve.interferenceEvents[i];
      if (!ev || ev.tick > tick || this.firedInterferenceIndices.has(i)) {
        continue;
      }
      this.firedInterferenceIndices.add(i);
      if (tick - ev.tick <= 1.6) {
        const strength = Math.max(
          0.7,
          Math.min(1.4, Math.sqrt(Math.max(ev.outputIntensity, 0.4))),
        );
        const phaseCol =
          ev.kind === 'destructive'
            ? '244, 63, 94'
            : phaseToNeonColor(complexPhase(ev.outputAmp)).rgb;
        this.effects.spawnInterference(
          ev.x,
          ev.y,
          ev.kind,
          nowMs,
          strength,
          phaseCol,
          state.reducedMotion,
        );
      }
    }

    // 2. Observer amber pulses
    for (let i = 0; i < solve.observerEvents.length; i++) {
      const ev = solve.observerEvents[i];
      if (!ev || ev.tick > tick || this.firedObserverIndices.has(i)) {
        continue;
      }
      this.firedObserverIndices.add(i);
      if (tick - ev.tick <= 1.6) {
        this.effects.spawnObserverPulse(ev.x, ev.y, nowMs);
      }
    }

    // 2b. Energy shifter E1 <-> E2 transition flashes & rings
    for (let i = 0; i < solve.energyShiftEvents.length; i++) {
      const ev = solve.energyShiftEvents[i];
      if (!ev || ev.tick > tick || this.firedEnergyShiftIndices.has(i)) {
        continue;
      }
      this.firedEnergyShiftIndices.add(i);
      if (tick - ev.tick <= 1.6) {
        this.effects.spawnEnergyShift(ev.x, ev.y, ev.toEnergy, nowMs, state.reducedMotion);
      }
    }

    // 3. Detector convergence particles
    for (const det of Object.values(solve.detectors)) {
      if (this.satisfiedDetectorIds.has(det.id)) {
        continue;
      }
      const received = this.computeDetectorIntensityAtTick(det, tick, state.playbackState);
      if (det.kind === 'detector') {
        if (received + FLOAT_EPS >= det.threshold) {
          this.satisfiedDetectorIds.add(det.id);
          this.effects.spawnDetectorConvergence(det.x, det.y, nowMs, state.reducedMotion);
        }
      } else {
        if (state.playbackState === 'completed' && received - FLOAT_EPS <= det.threshold) {
          this.satisfiedDetectorIds.add(det.id);
          this.effects.spawnDetectorConvergence(det.x, det.y, nowMs, state.reducedMotion);
        }
      }
    }

    this.lastPlayheadTick = tick;
  }

  private computeDetectorIntensityAtTick(
    det: SolveResult['detectors'][string],
    playheadTick: number,
    playbackState: RenderState['playbackState'],
  ): number {
    if (playbackState === 'completed') {
      return det.receivedIntensity;
    }
    let sum = 0;
    for (const hit of det.hits) {
      if (hit.tick <= playheadTick + FLOAT_EPS) {
        sum += hit.intensity;
      }
    }
    return sum;
  }

  private renderResonanceGuides(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    pieces: ReadonlyMap<string, PlacedPiece>,
    gridView: ResonanceGridView,
    metrics: BoardMetrics,
    nowMs: number,
  ): void {
    const dragOriginKey = state.dragPreview
      ? cellKey(state.dragPreview.from.x, state.dragPreview.from.y)
      : null;

    // Active valid preview piece (barrier_plate, phase_pi, phase_half_pi, etc.)
    let previewPiece: PlacedPiece | null = null;
    if (
      state.dragPreview &&
      state.dragPreview.hoverCell &&
      state.dragPreview.valid
    ) {
      previewPiece = {
        x: state.dragPreview.hoverCell.x,
        y: state.dragPreview.hoverCell.y,
        kind: state.dragPreview.kind,
      };
    } else if (!state.dragPreview && state.hoverPreview && state.hoverPreview.valid) {
      previewPiece = {
        x: state.hoverPreview.x,
        y: state.hoverPreview.y,
        kind: state.hoverPreview.kind,
      };
    }

    const previewAffectsResonance =
      previewPiece !== null &&
      (previewPiece.kind === 'barrier_plate_v' ||
        previewPiece.kind === 'barrier_plate_h' ||
        previewPiece.kind === 'phase_pi' ||
        previewPiece.kind === 'phase_half_pi');

    const effectiveGrid: ResonanceGridView =
      previewAffectsResonance && previewPiece
        ? {
            ...gridView,
            pieces: new Map([
              ...gridView.pieces.entries(),
              [cellKey(previewPiece.x, previewPiece.y), previewPiece],
            ]),
          }
        : gridView;

    // Show E2 resonance guides whenever E2 is relevant to the current board/stage
    let showE2Guides = state.hasEnergyShifter === true;
    if (!showE2Guides) {
      for (const piece of effectiveGrid.pieces.values()) {
        if (piece.kind === 'energy_shifter') {
          showE2Guides = true;
          break;
        }
      }
    }
    if (!showE2Guides && previewPiece?.kind === 'energy_shifter') {
      showE2Guides = true;
    }
    if (
      !showE2Guides &&
      state.solveResult &&
      state.solveResult.energyShiftEvents.length > 0
    ) {
      showE2Guides = true;
    }

    const drawnCavities = new Set<string>();
    const energiesToCheck: readonly EnergyLevel[] = showE2Guides ? [1, 2] : [1];

    const canonicalPairKey = (a: Coord, b: Coord, energy: EnergyLevel): string => {
      const ka = `${a.x},${a.y}`;
      const kb = `${b.x},${b.y}`;
      return ka < kb ? `${ka}|${kb}|E${energy}` : `${kb}|${ka}|E${energy}`;
    };

    const inspectBarrier = (
      x: number,
      y: number,
      dirs: readonly Dir[],
      sourceIsPreview: boolean,
    ): void => {
      for (const dir of dirs) {
        for (const energy of energiesToCheck) {
          const res = checkResonance(effectiveGrid, x, y, dir, energy);
          if (!res.valid || res.cavityCoords.length === 0) {
            continue;
          }
          const pairKey = canonicalPairKey({ x, y }, res.barrierCoord, energy);
          if (drawnCavities.has(pairKey)) {
            continue;
          }

          // Determine if this resonant cavity involves the current preview piece
          const previewKey = previewPiece ? cellKey(previewPiece.x, previewPiece.y) : null;
          const involvesPreview =
            sourceIsPreview ||
            (previewKey !== null &&
              (cellKey(res.barrierCoord.x, res.barrierCoord.y) === previewKey ||
                res.cavityCoords.some((c) => cellKey(c.x, c.y) === previewKey)));

          // If both E1 and E2 resonate on the same pair (rare), E1 takes priority
          if (
            energy === 2 &&
            drawnCavities.has(canonicalPairKey({ x, y }, res.barrierCoord, 1))
          ) {
            continue;
          }

          drawnCavities.add(pairKey);
          drawResonanceGuide(
            ctx,
            this.cellCenter(x, y),
            res.cavityCoords.map((c) => this.cellCenter(c.x, c.y)),
            this.cellCenter(res.barrierCoord.x, res.barrierCoord.y),
            res.orientation,
            metrics.cellSize,
            involvesPreview,
            nowMs,
            state.reducedMotion,
            energy,
          );
        }
      }
    };

    // 1. Placed barrier plates
    for (const [key, piece] of pieces.entries()) {
      if (key === dragOriginKey) {
        continue;
      }
      if (piece.kind === 'barrier_plate_v') {
        inspectBarrier(piece.x, piece.y, ['E', 'W'], false);
      } else if (piece.kind === 'barrier_plate_h') {
        inspectBarrier(piece.x, piece.y, ['N', 'S'], false);
      }
    }

    // 2. Preview barrier plate
    if (
      previewPiece &&
      (previewPiece.kind === 'barrier_plate_v' || previewPiece.kind === 'barrier_plate_h')
    ) {
      inspectBarrier(
        previewPiece.x,
        previewPiece.y,
        previewPiece.kind === 'barrier_plate_v' ? ['E', 'W'] : ['N', 'S'],
        true,
      );
    }

    // 3. Fixed potential barriers (supports block-to-block resonance & cavity phase-shifter preview)
    for (const cell of effectiveGrid.fixedCells.values()) {
      if (cell.kind === 'barrier' || cell.kind === 'high_barrier') {
        inspectBarrier(cell.x, cell.y, ['E', 'S'], false);
      }
    }
  }

  private renderStandingWaves(
    ctx: CanvasRenderingContext2D,
    solve: SolveResult,
    playheadTick: number,
    metrics: BoardMetrics,
    nowMs: number,
    reducedMotion: boolean,
  ): void {
    const activeByCavity = new Map<string, { sw: StandingWaveEvent; revealTick: number }>();
    for (const sw of solve.standingWaves) {
      const cellDist =
        Math.abs(sw.x - sw.plateCoord.x) + Math.abs(sw.y - sw.plateCoord.y);
      const revealTick = sw.tick + Math.max(0, cellDist - 0.5);
      if (revealTick > playheadTick) {
        continue;
      }
      const key = `${sw.x},${sw.y}|${sw.orientation}`;
      const existing = activeByCavity.get(key);
      if (!existing || sw.intensity >= existing.sw.intensity) {
        activeByCavity.set(key, { sw, revealTick });
      }
    }

    const s = metrics.cellSize;
    for (const { sw, revealTick } of activeByCavity.values()) {
      const center = this.cellCenter(sw.x, sw.y);
      const entryT = clamp((playheadTick - revealTick) * 2.2, 0.2, 1);
      const isCoherent = sw.tag === COHERENT_TAG;
      const phaseColor = isCoherent
        ? phaseToNeonColor(complexPhase(sw.amp))
        : DECOHERENT_COLOR;

      const spanHalf = s * 0.54;
      const isE2 = sw.energy === 2;
      const maxAmp = clamp(Math.sqrt(sw.intensity) * s * 0.26, s * 0.12, s * 0.28) * entryT;
      const osc = reducedMotion
        ? 1
        : Math.cos(nowMs * (isE2 ? 0.015 : 0.011) + complexPhase(sw.amp));
      const halfWaves = isE2 ? 3 : 2;
      const samples = isE2 ? 36 : 28;

      ctx.save();
      ctx.translate(center.x, center.y);
      if (sw.orientation === 'v') {
        ctx.rotate(Math.PI * 0.5);
      }

      // Luminous cavity standing-wave envelope fill
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const u = i / samples;
        const px = -spanHalf + u * spanHalf * 2;
        const py = Math.sin(u * Math.PI * halfWaves) * maxAmp;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      for (let i = samples; i >= 0; i--) {
        const u = i / samples;
        const px = -spanHalf + u * spanHalf * 2;
        const py = -Math.sin(u * Math.PI * halfWaves) * maxAmp;
        ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = `rgba(${phaseColor.rgb}, ${((isE2 ? 0.18 : 0.14) * entryT).toFixed(3)})`;
      ctx.fill();

      // Dashed harmonic envelope boundary
      ctx.strokeStyle = `rgba(${phaseColor.rgb}, ${(0.38 * entryT).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.setLineDash(isE2 ? [2.5, 2] : [3, 3]);
      for (const sign of [1, -1]) {
        ctx.beginPath();
        for (let i = 0; i <= samples; i++) {
          const u = i / samples;
          const px = -spanHalf + u * spanHalf * 2;
          const py = sign * Math.sin(u * Math.PI * halfWaves) * maxAmp;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Neon oscillating standing wave dual curves
      ctx.shadowColor = isE2 ? '#FFFFFF' : phaseColor.hex;
      ctx.shadowBlur = isE2 ? 12 : 10;
      for (const sign of [1, -1]) {
        ctx.beginPath();
        for (let i = 0; i <= samples; i++) {
          const u = i / samples;
          const px = -spanHalf + u * spanHalf * 2;
          const py = sign * osc * Math.sin(u * Math.PI * halfWaves) * maxAmp;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle =
          sign === 1 ? phaseColor.hex : `rgba(${phaseColor.rgb}, 0.45)`;
        ctx.lineWidth = sign === 1 ? Math.max(2, s * 0.042) : Math.max(1.2, s * 0.024);
        ctx.stroke();
      }
      if (isE2) {
        ctx.shadowBlur = 0;
        ctx.beginPath();
        for (let i = 0; i <= samples; i++) {
          const u = i / samples;
          const px = -spanHalf + u * spanHalf * 2;
          const py = osc * Math.sin(u * Math.PI * halfWaves) * maxAmp;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.lineWidth = Math.max(1, s * 0.018);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;

      // Crisp luminous nodes
      const nodeR = Math.max(2.2, s * 0.045);
      for (let k = 0; k <= halfWaves; k++) {
        const uNode = k / halfWaves;
        const nx = -spanHalf + uNode * spanHalf * 2;
        ctx.beginPath();
        ctx.arc(nx, 0, nodeR, 0, Math.PI * 2);
        ctx.fillStyle = isE2 ? '#FFFFFF' : phaseColor.coreHex;
        ctx.fill();
        ctx.strokeStyle = phaseColor.hex;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private renderWaveSegments(
    ctx: CanvasRenderingContext2D,
    solve: SolveResult,
    playheadTick: number,
    metrics: BoardMetrics,
    nowMs: number,
    reducedMotion: boolean,
  ): void {
    const decoherent: Array<{ seg: WaveSegment; progress: number }> = [];

    for (const seg of solve.segments) {
      if (seg.tick > playheadTick) {
        continue;
      }
      const duration = Math.max(1, seg.durationTicks ?? 1);
      const progress = clamp((playheadTick - seg.tick) / duration, 0, 1);
      if (progress <= 0.001) {
        continue;
      }
      if (seg.tag === COHERENT_TAG) {
        this.drawCoherentSegment(ctx, seg, progress, metrics, nowMs, reducedMotion);
      } else {
        decoherent.push({ seg, progress });
      }
    }

    for (const item of decoherent) {
      this.drawDecoherentSegment(ctx, item.seg, item.progress, metrics, nowMs, reducedMotion);
    }
  }

  /**
   * Always-on phase-colored coherent neon wave:
   * - Color shifts continuously with φ = atan2(im, re):
   *   0 = Neon Cyan (#22D3EE), +π/2 = Emerald (#34D399), π = Magenta/Coral (#F43F5E), -π/2 = Violet (#A78BFA).
   * - E1 (k1 = π/2): 1 full wavelength per cell (`cellSize`).
   * - E2 (k2 = 3π/4): 1.5× higher spatial frequency (`cellSize / 1.5`) with seamless C¹ tile continuity
   *   and sharper high-energy white-hot core filament.
   */
  private drawCoherentSegment(
    ctx: CanvasRenderingContext2D,
    seg: WaveSegment,
    progress: number,
    metrics: BoardMetrics,
    nowMs: number,
    reducedMotion: boolean,
  ): void {
    const start = this.cellCenter(seg.from.x, seg.from.y);
    const fullEnd = this.cellCenter(seg.to.x, seg.to.y);
    const hx = start.x + (fullEnd.x - start.x) * progress;
    const hy = start.y + (fullEnd.y - start.y) * progress;

    const dx = hx - start.x;
    const dy = hy - start.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) {
      return;
    }

    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;

    const s = metrics.cellSize;
    const isE2 = seg.energy === 2;
    const sqrtInt = Math.sqrt(Math.max(0.01, seg.intensity));
    const coreWidth = clamp(sqrtInt * s * 0.068, 1.6, s * 0.115);
    const isTunnel = seg.kind === 'tunnel';

    const physPhase = complexPhase(seg.amp);
    const color = phaseToNeonColor(physPhase);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Subtle straight optical axis reference line so wave crests & troughs stand out sharply
    ctx.strokeStyle = isE2
      ? `rgba(233, 213, 255, ${isTunnel ? 0.18 : 0.3})`
      : `rgba(${color.rgb}, ${isTunnel ? 0.14 : 0.22})`;
    ctx.lineWidth = Math.max(1, coreWidth * (isE2 ? 0.5 : 0.42));
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(hx, hy);
    ctx.stroke();

    // 2. Spatially phase-locked sinusoidal wave:
    // E1 -> 1.0 cycle/cell; E2 -> 1.5 cycles/cell (exact k2/k1 = 1.5 frequency ratio)
    const freqScale = isE2 ? 1.5 : 1.0;
    const wavelength = Math.max(12, s / freqScale);
    const k = (Math.PI * 2) / wavelength;
    const spatialOrigin = (seg.from.x * ux + seg.from.y * uy) * s;
    const waveTime = reducedMotion ? 0 : nowMs * (isE2 ? 0.0115 : 0.0085);
    const waveAmp = clamp(sqrtInt * s * (isE2 ? 0.152 : 0.145), 3.0, s * 0.21);
    const steps = Math.max(isE2 ? 18 : 12, Math.ceil(len / (isE2 ? 1.75 : 2.5)));

    const traceSinePath = (): void => {
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const dist = (len * i) / steps;
        const offset = Math.sin((spatialOrigin + dist) * k - waveTime + physPhase) * waveAmp;
        const px = start.x + ux * dist + nx * offset;
        const py = start.y + uy * dist + ny * offset;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    };

    // Wide neon bloom aura along the sine waveform
    traceSinePath();
    ctx.strokeStyle = `rgba(${color.rgb}, ${isTunnel ? 0.18 : isE2 ? 0.34 : 0.28})`;
    ctx.lineWidth = coreWidth * (isE2 ? 3.5 : 3.1);
    ctx.stroke();

    // Vivid neon phase-colored wave body
    ctx.shadowColor = isE2 ? '#FFFFFF' : color.hex;
    ctx.shadowBlur = isTunnel ? 6 : isE2 ? 15 : 12;
    traceSinePath();
    ctx.strokeStyle = isTunnel ? `rgba(${color.rgb}, 0.72)` : color.hex;
    ctx.lineWidth = coreWidth * (isE2 ? 1.02 : 0.96);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Bright hot inner filament along the sine curve (extra sharp & luminous for E2)
    if (!isTunnel) {
      traceSinePath();
      ctx.strokeStyle = isE2 ? '#FFFFFF' : color.coreHex;
      ctx.globalAlpha = isE2 ? 0.92 : 0.75;
      ctx.lineWidth = Math.max(isE2 ? 1.15 : 0.9, coreWidth * (isE2 ? 0.44 : 0.32));
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Leading luminous photon wavefront bead while propagating
    if (progress < 0.999) {
      const headOffset = Math.sin((spatialOrigin + len) * k - waveTime + physPhase) * waveAmp;
      const tipX = hx + nx * headOffset;
      const tipY = hy + ny * headOffset;
      const tipR = Math.max(3, coreWidth * (isE2 ? 1.28 : 1.15));

      const tipGlow = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, tipR * 3.4);
      tipGlow.addColorStop(0, '#FFFFFF');
      tipGlow.addColorStop(0.32, isE2 ? 'rgba(233, 213, 255, 0.85)' : `rgba(${color.rgb}, 0.75)`);
      tipGlow.addColorStop(1, `rgba(${color.rgb}, 0)`);
      ctx.fillStyle = tipGlow;
      ctx.beginPath();
      ctx.arc(tipX, tipY, tipR * 3.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(tipX, tipY, tipR * (isE2 ? 0.56 : 0.48), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * Decoherent (Quantum Observer measured) beam:
   * Amber Gold (#F59E0B) classical particle stream without wave oscillation.
   * E2 streams pack 1.5× denser particles with brighter white-hot cores.
   */
  private drawDecoherentSegment(
    ctx: CanvasRenderingContext2D,
    seg: WaveSegment,
    progress: number,
    metrics: BoardMetrics,
    nowMs: number,
    reducedMotion: boolean,
  ): void {
    const start = this.cellCenter(seg.from.x, seg.from.y);
    const fullEnd = this.cellCenter(seg.to.x, seg.to.y);
    const hx = start.x + (fullEnd.x - start.x) * progress;
    const hy = start.y + (fullEnd.y - start.y) * progress;

    const dx = hx - start.x;
    const dy = hy - start.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) {
      return;
    }

    const ux = dx / len;
    const uy = dy / len;
    const s = metrics.cellSize;
    const isE2 = seg.energy === 2;
    const sqrtInt = Math.sqrt(Math.max(0.01, seg.intensity));
    const coreWidth = clamp(sqrtInt * s * 0.075, 1.7, s * 0.12);

    ctx.save();
    ctx.lineCap = 'round';

    // Warm amber particle-track halo
    ctx.strokeStyle = `rgba(${DECOHERENT_COLOR.rgb}, ${isE2 ? 0.22 : 0.16})`;
    ctx.lineWidth = coreWidth * (isE2 ? 2.9 : 2.6);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(hx, hy);
    ctx.stroke();

    // Subtle dashed classical trajectory guide
    const dashLen = Math.max(3, s * (isE2 ? 0.068 : 0.095));
    const gapLen = Math.max(4, s * (isE2 ? 0.088 : 0.125));
    const cycle = dashLen + gapLen;
    ctx.strokeStyle = `rgba(${DECOHERENT_COLOR.rgb}, 0.55)`;
    ctx.lineWidth = Math.max(1.2, coreWidth * 0.52);
    ctx.setLineDash([dashLen, gapLen]);
    ctx.lineDashOffset = reducedMotion ? 0 : -((nowMs * (isE2 ? 0.068 : 0.048)) % cycle);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Glowing discrete amber-gold photon particle stream (1.5× denser for E2)
    const spacing = Math.max(isE2 ? 7.5 : 11, s * (isE2 ? 0.168 : 0.25));
    const drift = reducedMotion ? spacing * 0.5 : (nowMs * (isE2 ? 0.068 : 0.048)) % spacing;
    const beadR = clamp(coreWidth * 0.65, 2.0, 4.0);

    ctx.shadowColor = isE2 ? '#FFFFFF' : DECOHERENT_COLOR.hex;
    ctx.shadowBlur = isE2 ? 11 : 9;
    for (let d = drift; d <= len - 1; d += spacing) {
      const px = start.x + ux * d;
      const py = start.y + uy * d;
      ctx.fillStyle = DECOHERENT_COLOR.hex;
      ctx.beginPath();
      ctx.arc(px, py, beadR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isE2 ? '#FFFFFF' : DECOHERENT_COLOR.coreHex;
      ctx.beginPath();
      ctx.arc(px, py, beadR * (isE2 ? 0.52 : 0.42), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;

    if (progress < 0.999) {
      const tipR = Math.max(3, coreWidth * 1.0);
      ctx.shadowColor = DECOHERENT_COLOR.hex;
      ctx.shadowBlur = 10;
      ctx.fillStyle = DECOHERENT_COLOR.hex;
      ctx.beginPath();
      ctx.arc(hx, hy, tipR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = DECOHERENT_COLOR.coreHex;
      ctx.beginPath();
      ctx.arc(hx, hy, tipR * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * Subtle always-on diagnostic labels (Δφ=0 / Δφ=π) at active interference cells.
   */
  private renderInterferenceMarkers(
    ctx: CanvasRenderingContext2D,
    solve: SolveResult,
    playheadTick: number,
    metrics: BoardMetrics,
  ): void {
    const latestByCell = new Map<string, InterferenceEvent>();
    for (const ev of solve.interferenceEvents) {
      if (ev.tick > playheadTick || ev.kind === 'partial') {
        continue;
      }
      const key = `${ev.x},${ev.y}|${ev.kind}`;
      const prev = latestByCell.get(key);
      if (!prev || ev.tick >= prev.tick) {
        latestByCell.set(key, ev);
      }
    }

    if (latestByCell.size === 0) {
      return;
    }

    const s = metrics.cellSize;
    const fontSize = Math.max(8, Math.min(10.5, Math.round(s * 0.165)));
    ctx.save();
    ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const ev of latestByCell.values()) {
      const center = this.cellCenter(ev.x, ev.y);
      const isConstructive = ev.kind === 'constructive';
      const label = isConstructive ? 'Δφ=0' : 'Δφ=π';
      const borderCol = isConstructive ? PALETTE.emerald : PALETTE.magenta;
      const textCol = isConstructive ? '#A7F3D0' : '#FDA4AF';

      const textW = ctx.measureText(label).width;
      const pillW = textW + 10;
      const pillH = fontSize + 5;

      // Pin neatly near upper-right edge of the interference cell so beam stays unobstructed
      const bx = clamp(
        center.x + s * 0.24,
        metrics.originX + pillW * 0.5 + 2,
        metrics.originX + metrics.boardWidth - pillW * 0.5 - 2,
      );
      const by = clamp(
        center.y - s * 0.34,
        metrics.originY + pillH * 0.5 + 2,
        metrics.originY + metrics.boardHeight - pillH * 0.5 - 2,
      );

      drawPillRect(ctx, bx - pillW * 0.5, by - pillH * 0.5, pillW, pillH, pillH * 0.5);
      ctx.fillStyle = 'rgba(9, 13, 20, 0.88)';
      ctx.fill();
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.fillStyle = textCol;
      ctx.fillText(label, bx, by + 0.5);
    }

    ctx.restore();
  }

  private renderDynamicFixedCells(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    fixedCells: ReadonlyMap<string, PlacedFixedCell>,
    metrics: BoardMetrics,
    nowMs: number,
  ): void {
    const solve = state.solveResult;
    const isRunningOrDone = solve !== null && state.playbackState !== 'idle';

    const gateStates = new Map<string, GateVisualState>();
    if (isRunningOrDone) {
      const gateAgg = new Map<
        string,
        { opened: boolean; firstOpenTick: number; lastBlockedTick: number }
      >();
      for (const ev of solve.gateEvents) {
        if (ev.tick > state.playheadTick) {
          continue;
        }
        const key = cellKey(ev.x, ev.y);
        const cur = gateAgg.get(key) ?? {
          opened: false,
          firstOpenTick: Infinity,
          lastBlockedTick: -Infinity,
        };
        if (ev.opened) {
          cur.opened = true;
          if (ev.tick < cur.firstOpenTick) {
            cur.firstOpenTick = ev.tick;
          }
        } else if (ev.tick > cur.lastBlockedTick) {
          cur.lastBlockedTick = ev.tick;
        }
        gateAgg.set(key, cur);
      }

      for (const [key, agg] of gateAgg.entries()) {
        const openProgress = agg.opened
          ? clamp((state.playheadTick - agg.firstOpenTick) * 2.8, 0, 1)
          : 0;
        const blockFlash =
          !agg.opened && agg.lastBlockedTick > -Infinity
            ? Math.exp(-Math.max(0, state.playheadTick - agg.lastBlockedTick) * 2.2)
            : 0;
        gateStates.set(key, {
          opened: agg.opened,
          openProgress,
          blockFlash,
        });
      }
    }

    for (const cell of fixedCells.values()) {
      if (
        cell.kind === 'wall' ||
        cell.kind === 'barrier' ||
        cell.kind === 'high_barrier'
      ) {
        continue;
      }
      const center = this.cellCenter(cell.x, cell.y);

      switch (cell.kind) {
        case 'emitter':
          drawEmitter(
            ctx,
            center.x,
            center.y,
            metrics.cellSize,
            cell.dir,
            isRunningOrDone,
            nowMs,
            state.reducedMotion,
          );
          break;
        case 'detector': {
          const detResult = isRunningOrDone ? solve.detectors[cell.id] : undefined;
          const currentIntensity = detResult
            ? this.computeDetectorIntensityAtTick(detResult, state.playheadTick, state.playbackState)
            : 0;
          const visual: DetectorVisualState = {
            currentIntensity,
            satisfied: detResult ? currentIntensity + FLOAT_EPS >= detResult.threshold : false,
            alert: false,
            playbackState: state.playbackState,
          };
          drawDetector(
            ctx,
            center.x,
            center.y,
            metrics.cellSize,
            cell.targetIntensity,
            visual,
            nowMs,
            state.reducedMotion,
          );
          break;
        }
        case 'dark_detector': {
          const detResult = isRunningOrDone ? solve.detectors[cell.id] : undefined;
          const currentIntensity = detResult
            ? this.computeDetectorIntensityAtTick(detResult, state.playheadTick, state.playbackState)
            : 0;
          const maxThreshold = detResult ? detResult.threshold : (cell.maxIntensity ?? 0.05);
          const alert = isRunningOrDone && currentIntensity - FLOAT_EPS > maxThreshold;
          const visual: DetectorVisualState = {
            currentIntensity,
            satisfied: isRunningOrDone && !alert,
            alert,
            playbackState: state.playbackState,
          };
          drawDarkDetector(
            ctx,
            center.x,
            center.y,
            metrics.cellSize,
            cell.maxIntensity,
            visual,
            nowMs,
            state.reducedMotion,
          );
          break;
        }
        case 'intensity_gate': {
          const gState: GateVisualState = gateStates.get(cellKey(cell.x, cell.y)) ?? {
            opened: false,
            openProgress: 0,
            blockFlash: 0,
          };
          drawIntensityGate(
            ctx,
            center.x,
            center.y,
            metrics.cellSize,
            cell.threshold,
            cell.allowedDirs,
            gState,
            nowMs,
            state.reducedMotion,
          );
          break;
        }
      }
    }
  }

  private renderPieces(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    pieces: ReadonlyMap<string, PlacedPiece>,
    metrics: BoardMetrics,
    nowMs: number,
  ): void {
    const observerStatus = new Map<string, { triggered: boolean; pulse: number }>();
    const energyStatus = new Map<
      string,
      { triggered: boolean; pulse: number; toEnergy: EnergyLevel }
    >();
    if (state.solveResult && state.playbackState !== 'idle') {
      for (const ev of state.solveResult.observerEvents) {
        if (ev.tick > state.playheadTick) {
          continue;
        }
        const key = cellKey(ev.x, ev.y);
        const pulse = Math.exp(-Math.max(0, state.playheadTick - ev.tick) * 2.4);
        const prev = observerStatus.get(key);
        if (!prev || pulse > prev.pulse) {
          observerStatus.set(key, { triggered: true, pulse });
        }
      }
      for (const ev of state.solveResult.energyShiftEvents) {
        if (ev.tick > state.playheadTick) {
          continue;
        }
        const key = cellKey(ev.x, ev.y);
        const pulse = Math.exp(-Math.max(0, state.playheadTick - ev.tick) * 2.1);
        const prev = energyStatus.get(key);
        if (!prev || pulse > prev.pulse) {
          energyStatus.set(key, { triggered: true, pulse, toEnergy: ev.toEnergy });
        }
      }
    }

    const dragOriginKey = state.dragPreview
      ? cellKey(state.dragPreview.from.x, state.dragPreview.from.y)
      : null;

    for (const [key, piece] of pieces.entries()) {
      const center = this.cellCenter(piece.x, piece.y);
      const isDragOrigin = key === dragOriginKey;
      const obs = observerStatus.get(key);
      const en = energyStatus.get(key);

      drawPiece(ctx, center.x, center.y, metrics.cellSize, piece.kind, {
        fixed: piece.fixed === true,
        alpha: isDragOrigin ? 0.24 : 1,
        observerTriggered: obs?.triggered ?? false,
        observerPulse: obs?.pulse ?? 0,
        energyTriggered: en?.triggered ?? false,
        energyPulse: en?.pulse ?? 0,
        energyTo: en?.toEnergy ?? 2,
        nowMs,
        reducedMotion: state.reducedMotion,
      });
    }
  }

  private renderPlacementGhost(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    metrics: BoardMetrics,
    nowMs: number,
  ): void {
    const { cols, rows } = metrics;

    if (state.dragPreview && state.dragPreview.hoverCell) {
      const hc = state.dragPreview.hoverCell;
      if (isInBounds(hc.x, hc.y, cols, rows)) {
        const center = this.cellCenter(hc.x, hc.y);
        drawPiece(ctx, center.x, center.y, metrics.cellSize, state.dragPreview.kind, {
          alpha: state.dragPreview.valid ? 0.48 : 0.3,
          tint: state.dragPreview.valid ? 'valid' : 'invalid',
          nowMs,
          reducedMotion: state.reducedMotion,
        });
      }
      return;
    }

    if (!state.dragPreview && state.hoverPreview) {
      const hp = state.hoverPreview;
      if (isInBounds(hp.x, hp.y, cols, rows)) {
        const center = this.cellCenter(hp.x, hp.y);
        drawPiece(ctx, center.x, center.y, metrics.cellSize, hp.kind, {
          alpha: hp.valid ? 0.6 : 0.36,
          tint: hp.valid ? 'valid' : 'invalid',
          nowMs,
          reducedMotion: state.reducedMotion,
        });
      }
    }
  }

  private renderDraggedPiece(
    ctx: CanvasRenderingContext2D,
    drag: NonNullable<RenderState['dragPreview']>,
    metrics: BoardMetrics,
    nowMs: number,
    reducedMotion: boolean,
  ): void {
    const liftScale = reducedMotion ? 1 : 1.07;

    ctx.save();
    ctx.translate(drag.currentX, drag.currentY);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(2, 6, metrics.cellSize * 0.36, metrics.cellSize * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.scale(liftScale, liftScale);
    drawPiece(ctx, 0, 0, metrics.cellSize, drag.kind, {
      alpha: drag.valid || drag.hoverCell === null ? 0.94 : 0.72,
      tint: drag.hoverCell !== null && !drag.valid ? 'invalid' : 'none',
      nowMs,
      reducedMotion,
    });
    ctx.restore();
  }

  /**
   * Precision Analysis Mode (PHASE VIEW):
   * Overlays exact phase pills (0, π/2, π, 3π/2, OBS, and E2·prefix for high-energy waves)
   * colored in their neon phase hue plus directional wavefront chevrons.
   */
  private renderPhaseOverlay(
    ctx: CanvasRenderingContext2D,
    solve: SolveResult,
    playheadTick: number,
    metrics: BoardMetrics,
  ): void {
    const edgeMap = new Map<string, { seg: WaveSegment; progress: number }>();

    for (const seg of solve.segments) {
      if (seg.tick > playheadTick) {
        continue;
      }
      const duration = Math.max(1, seg.durationTicks ?? 1);
      const progress = clamp((playheadTick - seg.tick) / duration, 0, 1);
      if (progress < 0.32) {
        continue;
      }
      const tagClass = seg.tag === COHERENT_TAG ? 'C' : 'O';
      const edgeKey = `${seg.from.x},${seg.from.y}->${seg.to.x},${seg.to.y}|${seg.dir}|E${seg.energy}|${tagClass}`;
      const existing = edgeMap.get(edgeKey);
      if (!existing || seg.tick >= existing.seg.tick) {
        edgeMap.set(edgeKey, { seg, progress });
      }
    }

    const s = metrics.cellSize;
    const fontSize = Math.max(8, Math.min(11, Math.round(s * 0.165)));
    const placedBadges: Array<{ x: number; y: number }> = [];
    const minBadgeDist = s * 0.44;

    ctx.save();
    ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const { seg, progress } of edgeMap.values()) {
      const start = this.cellCenter(seg.from.x, seg.from.y);
      const end = this.cellCenter(seg.to.x, seg.to.y);
      const hx = start.x + (end.x - start.x) * progress;
      const hy = start.y + (end.y - start.y) * progress;

      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) {
        continue;
      }
      const ux = dx / len;
      const uy = dy / len;
      const nx = -uy;
      const ny = ux;

      const isDecoherent = seg.tag !== COHERENT_TAG;
      const isE2 = seg.energy === 2;
      const color = isDecoherent
        ? DECOHERENT_COLOR
        : phaseToNeonColor(complexPhase(seg.amp));

      // Directional wavefront chevron
      const arrowFrac = Math.min(progress * 0.72, 0.72);
      const ax = start.x + dx * arrowFrac;
      const ay = start.y + dy * arrowFrac;
      const arrowSize = Math.max(4, s * 0.082);

      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(Math.atan2(uy, ux));
      ctx.fillStyle = isE2 ? '#FFFFFF' : color.coreHex;
      ctx.beginPath();
      ctx.moveTo(arrowSize * 0.85, 0);
      ctx.lineTo(-arrowSize * 0.65, -arrowSize * 0.58);
      ctx.lineTo(-arrowSize * 0.35, 0);
      ctx.lineTo(-arrowSize * 0.65, arrowSize * 0.58);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const midX = (start.x + hx) * 0.5;
      const midY = (start.y + hy) * 0.5;
      const side = isDecoherent || isE2 ? -1 : 1;
      const offsetDist = s * 0.24;
      let bx = midX + nx * offsetDist * side;
      let by = midY + ny * offsetDist * side;

      const collides = (px: number, py: number): boolean =>
        placedBadges.some((b) => Math.hypot(b.x - px, b.y - py) < minBadgeDist);

      if (collides(bx, by)) {
        const altX = midX - nx * offsetDist * side;
        const altY = midY - ny * offsetDist * side;
        if (!collides(altX, altY)) {
          bx = altX;
          by = altY;
        } else {
          continue;
        }
      }

      placedBadges.push({ x: bx, y: by });

      const baseLabel = isDecoherent ? 'OBS' : formatPhaseLabel(complexPhase(seg.amp));
      const label = isE2 ? `E2·${baseLabel}` : baseLabel;
      const textW = ctx.measureText(label).width;
      const pillW = Math.max(fontSize * 1.65, textW + 8);
      const pillH = fontSize + 5;

      drawPillRect(ctx, bx - pillW * 0.5, by - pillH * 0.5, pillW, pillH, pillH * 0.5);
      ctx.fillStyle = isE2 ? 'rgba(22, 16, 44, 0.94)' : 'rgba(9, 13, 20, 0.9)';
      ctx.fill();
      ctx.strokeStyle = isE2 ? PALETTE.violet : color.hex;
      ctx.lineWidth = isE2 ? 1.35 : 1.15;
      ctx.stroke();

      ctx.fillStyle = isE2 ? '#F5F3FF' : color.coreHex;
      ctx.fillText(label, bx, by + 0.5);
    }

    ctx.restore();
  }
}
