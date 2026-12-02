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

const FONT_STACK = "'Inter', 'Noto Sans JP', -apple-system, BlinkMacSystemFont, sans-serif";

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
 * Strictly architectural ceramic × cobalt × copper visual language.
 */
export class TunnelSplitRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly boardCache = new BoardStaticCache();
  private readonly effects = new EffectsPool();

  private cssWidth = 1;
  private cssHeight = 1;
  private metrics: BoardMetrics;

  // Effect trigger tracking across frames
  private lastSolveResult: SolveResult | null = null;
  private lastPlayheadTick = -1;
  private readonly firedInterferenceIndices = new Set<number>();
  private readonly firedObserverIndices = new Set<number>();
  private readonly satisfiedDetectorIds = new Set<string>();
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    const initialW = Math.max(1, canvas.clientWidth || canvas.width || 640);
    const initialH = Math.max(1, canvas.clientHeight || canvas.height || 420);
    this.metrics = this.computeMetrics(initialW, initialH, this.getDevicePixelRatio(), GRID_COLS, GRID_ROWS);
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

    // Recompute layout if board dimensions or DPR changed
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
      this.metrics = this.computeMetrics(this.cssWidth, this.cssHeight, currentDpr, cols, rows);
    }

    const ctx = this.ctx;
    const metrics = this.metrics;

    // Synchronize transient effect state with solveResult and playheadTick
    this.syncTransientEffects(state, nowMs);

    ctx.save();
    ctx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);

    // 1. Static cached ceramic board (outer table, speckle, coordinates, grout, walls, thick barriers)
    this.boardCache.draw(ctx, state.board, metrics);

    // Build lookup maps matching solver precedence for resonance guides & pieces
    const { fixedCells, pieces, gridView } = this.buildBoardMaps(state);

    // 2. Resonance space guides for placed/fixed & hovered/dragged resonance plates
    this.renderResonanceGuides(ctx, state, pieces, gridView, metrics, nowMs);

    // 3. Selection brackets and placement cell highlight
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
        drawPlacementCellHighlight(ctx, center.x, center.y, metrics.cellSize, state.dragPreview.valid);
      }
    } else if (state.hoverPreview && isInBounds(state.hoverPreview.x, state.hoverPreview.y, cols, rows)) {
      const center = this.cellCenter(state.hoverPreview.x, state.hoverPreview.y);
      drawPlacementCellHighlight(
        ctx,
        center.x,
        center.y,
        metrics.cellSize,
        state.hoverPreview.valid,
      );
    }

    // 4. Active standing wave envelopes inside 1-tile resonance cavities
    if (state.solveResult && state.playbackState !== 'idle') {
      this.renderStandingWaves(ctx, state.solveResult, state.playheadTick, metrics, nowMs, state.reducedMotion);
    }

    // 5. Animated quantum coherent & decoherent observer beams
    if (state.solveResult && state.playbackState !== 'idle') {
      this.renderWaveSegments(ctx, state.solveResult, state.playheadTick, metrics, nowMs, state.reducedMotion);
    }

    // 6. Live fixed optical cells (emitter, detector, dark_detector, intensity_gate)
    this.renderDynamicFixedCells(ctx, state, fixedCells, metrics, nowMs);

    // 7. Board optical pieces (fixedPieces + placedPieces)
    this.renderPieces(ctx, state, pieces, metrics, nowMs);

    // 8. Hover ghost piece or drag snap preview inside target cell
    this.renderPlacementGhost(ctx, state, metrics, nowMs);

    // 9. Transient interference flashes/ripples, observer pulses & detector convergence particles
    this.effects.render(ctx, metrics, nowMs, state.reducedMotion);

    // 10. Phase View overlay (phase badges & directional phase arrows)
    if (state.phaseView && state.solveResult && state.playbackState !== 'idle') {
      this.renderPhaseOverlay(ctx, state.solveResult, state.playheadTick, metrics);
    }

    // 11. Floating smoothly lifted dragged piece on top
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

    // Center the full (labels + board) composition comfortably inside the canvas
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

    // For resonance guide checks, exclude the piece currently being dragged from its origin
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

    // 1. Trigger interference flashes & ripples when crossing event ticks
    for (let i = 0; i < solve.interferenceEvents.length; i++) {
      const ev = solve.interferenceEvents[i];
      if (!ev || ev.tick > tick || this.firedInterferenceIndices.has(i)) {
        continue;
      }
      this.firedInterferenceIndices.add(i);
      // Only spawn visual burst if playhead is reasonably near the event tick
      if (tick - ev.tick <= 1.6) {
        const strength = Math.max(0.7, Math.min(1.4, Math.sqrt(Math.max(ev.outputIntensity, 0.4))));
        this.effects.spawnInterference(ev.x, ev.y, ev.kind, nowMs, strength);
      }
    }

    // 2. Trigger observer EM pulse ripples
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

    // 3. Trigger detector convergence micro-particles on transition to satisfied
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
        // Dark detector celebrates satisfaction upon completion with 0% excess hit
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
    const drawForPlate = (
      x: number,
      y: number,
      kind: 'res_v' | 'res_h',
      isPreview: boolean,
    ): void => {
      const dirs: readonly Dir[] = kind === 'res_v' ? ['E', 'W'] : ['N', 'S'];
      for (const dir of dirs) {
        const res = checkResonance(gridView, x, y, dir, kind);
        if (res.valid) {
          drawResonanceGuide(
            ctx,
            this.cellCenter(x, y),
            this.cellCenter(res.gapCoord.x, res.gapCoord.y),
            this.cellCenter(res.barrierCoord.x, res.barrierCoord.y),
            res.orientation,
            metrics.cellSize,
            isPreview,
            nowMs,
            state.reducedMotion,
          );
        }
      }
    };

    const dragOriginKey = state.dragPreview
      ? cellKey(state.dragPreview.from.x, state.dragPreview.from.y)
      : null;

    // Placed & fixed resonance plates
    for (const [key, piece] of pieces.entries()) {
      if (key === dragOriginKey) {
        continue;
      }
      if (piece.kind === 'res_v' || piece.kind === 'res_h') {
        drawForPlate(piece.x, piece.y, piece.kind, false);
      }
    }

    // Active drag hover preview resonance guide
    if (
      state.dragPreview &&
      state.dragPreview.hoverCell &&
      state.dragPreview.valid &&
      (state.dragPreview.kind === 'res_v' || state.dragPreview.kind === 'res_h')
    ) {
      drawForPlate(
        state.dragPreview.hoverCell.x,
        state.dragPreview.hoverCell.y,
        state.dragPreview.kind,
        true,
      );
    } else if (
      !state.dragPreview &&
      state.hoverPreview &&
      state.hoverPreview.valid &&
      (state.hoverPreview.kind === 'res_v' || state.hoverPreview.kind === 'res_h')
    ) {
      drawForPlate(
        state.hoverPreview.x,
        state.hoverPreview.y,
        state.hoverPreview.kind,
        true,
      );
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
    // Deduplicate active standing waves per cavity cell (keep strongest active intensity)
    const activeByCavity = new Map<string, StandingWaveEvent>();
    for (const sw of solve.standingWaves) {
      if (sw.tick > playheadTick) {
        continue;
      }
      const key = `${sw.x},${sw.y}|${sw.orientation}`;
      const existing = activeByCavity.get(key);
      if (!existing || sw.intensity >= existing.intensity) {
        activeByCavity.set(key, sw);
      }
    }

    const s = metrics.cellSize;
    for (const sw of activeByCavity.values()) {
      const center = this.cellCenter(sw.x, sw.y);
      const entryT = clamp((playheadTick - sw.tick) * 2.2, 0.15, 1);
      const isCoherent = sw.tag === COHERENT_TAG;
      const primaryRgb = isCoherent ? '27, 73, 196' : '200, 67, 43';
      const accentHex = isCoherent ? PALETTE.copper : PALETTE.accent;

      const spanHalf = s * 0.54;
      const maxAmp = clamp(Math.sqrt(sw.intensity) * s * 0.25, s * 0.1, s * 0.27) * entryT;
      const osc = reducedMotion ? 1 : Math.cos(nowMs * 0.011 + complexPhase(sw.amp));
      const halfWaves = 2; // 2 antinodes + 3 crisp nodes (ends + center)
      const samples = 28;

      ctx.save();
      ctx.translate(center.x, center.y);
      if (sw.orientation === 'v') {
        ctx.rotate(Math.PI * 0.5);
      }

      // Soft resonant cavity fill between upper & lower static envelope bounds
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
      ctx.fillStyle = `rgba(${primaryRgb}, ${(0.11 * entryT).toFixed(3)})`;
      ctx.fill();

      // Static dashed harmonic envelope boundary (always visible for geometric clarity)
      ctx.strokeStyle = `rgba(${primaryRgb}, ${(0.34 * entryT).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3, 3]);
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

      // Oscillating standing wave dual curves (+osc and -osc)
      for (const sign of [1, -1]) {
        ctx.beginPath();
        for (let i = 0; i <= samples; i++) {
          const u = i / samples;
          const px = -spanHalf + u * spanHalf * 2;
          const py = sign * osc * Math.sin(u * Math.PI * halfWaves) * maxAmp;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = sign === 1 ? `rgba(${primaryRgb}, 0.92)` : `rgba(${primaryRgb}, 0.45)`;
        ctx.lineWidth = sign === 1 ? Math.max(1.8, s * 0.04) : Math.max(1.2, s * 0.024);
        ctx.stroke();
      }

      // Antinode subtle vertical resonance bars (copper/cobalt highlight)
      for (let k = 0; k < halfWaves; k++) {
        const uAnti = (k + 0.5) / halfWaves;
        const ax = -spanHalf + uAnti * spanHalf * 2;
        const ay = Math.abs(osc) * maxAmp * 0.85;
        ctx.strokeStyle = accentHex;
        ctx.globalAlpha = 0.45 * entryT;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(ax, -ay);
        ctx.lineTo(ax, ay);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Crisp standing-wave node markers (zero crossings)
      const nodeR = Math.max(2.2, s * 0.045);
      for (let k = 0; k <= halfWaves; k++) {
        const uNode = k / halfWaves;
        const nx = -spanHalf + uNode * spanHalf * 2;
        ctx.beginPath();
        ctx.arc(nx, 0, nodeR, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.board;
        ctx.fill();
        ctx.strokeStyle = isCoherent ? PALETTE.accent : PALETTE.copper;
        ctx.lineWidth = 1.4;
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
    // Draw coherent cobalt waves first, then decoherent copper streams on top
    const decoherent: Array<{ seg: WaveSegment; progress: number }> = [];

    for (const seg of solve.segments) {
      if (seg.tick > playheadTick) {
        continue;
      }
      const progress = clamp(playheadTick - seg.tick, 0, 1);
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
    const sqrtInt = Math.sqrt(Math.max(0.01, seg.intensity));
    const coreWidth = clamp(sqrtInt * s * 0.088, 1.7, s * 0.145);
    const isTunnel = seg.kind === 'tunnel';

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Outer soft cobalt optical aura
    ctx.strokeStyle = isTunnel
      ? 'rgba(27, 73, 196, 0.14)'
      : 'rgba(27, 73, 196, 0.2)';
    ctx.lineWidth = coreWidth * 2.55;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(hx, hy);
    ctx.stroke();

    if (reducedMotion) {
      // Clean static straight cobalt beam
      ctx.strokeStyle = isTunnel ? 'rgba(27, 73, 196, 0.65)' : PALETTE.accent;
      ctx.lineWidth = coreWidth;
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(hx, hy);
      ctx.stroke();
    } else {
      // Crisp central cobalt beam core
      ctx.strokeStyle = isTunnel ? 'rgba(27, 73, 196, 0.55)' : PALETTE.accent;
      ctx.lineWidth = coreWidth * 0.82;
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(hx, hy);
      ctx.stroke();

      // Subtle flowing quantum sine-wave modulation phase-locked to complexPhase(seg.amp)
      const waveAmp = clamp(sqrtInt * s * 0.055, 1.3, s * 0.085);
      const wavelength = Math.max(18, s * 0.62);
      const k = (Math.PI * 2) / wavelength;
      const phaseOffset = complexPhase(seg.amp) - nowMs * 0.009;
      const steps = Math.max(8, Math.ceil(len / 3.5));

      ctx.strokeStyle = isTunnel
        ? 'rgba(77, 127, 255, 0.55)'
        : 'rgba(27, 73, 196, 0.78)';
      ctx.lineWidth = Math.max(1.25, coreWidth * 0.44);
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const dist = (len * i) / steps;
        // Taper subtly at start/end for clean optical continuity across corners
        const edgeFade = Math.sin(Math.min(1, dist / (s * 0.22)) * Math.PI * 0.5);
        const offset = Math.sin(dist * k + phaseOffset) * waveAmp * edgeFade;
        const px = start.x + ux * dist + nx * offset;
        const py = start.y + uy * dist + ny * offset;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Specular porcelain-cobalt centerline highlight on strong coherent beams
    if (!isTunnel && seg.intensity >= 0.45) {
      ctx.strokeStyle = 'rgba(252, 251, 248, 0.42)';
      ctx.lineWidth = Math.max(0.8, coreWidth * 0.22);
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(hx, hy);
      ctx.stroke();
    }

    // Crisp leading wavefront tip bead while traveling
    if (progress < 0.999) {
      const tipR = Math.max(2.6, coreWidth * 0.92);
      const tipGlow = ctx.createRadialGradient(hx, hy, 0, hx, hy, tipR * 2.4);
      tipGlow.addColorStop(0, 'rgba(27, 73, 196, 0.65)');
      tipGlow.addColorStop(1, 'rgba(27, 73, 196, 0)');
      ctx.fillStyle = tipGlow;
      ctx.beginPath();
      ctx.arc(hx, hy, tipR * 2.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = PALETTE.board;
      ctx.beginPath();
      ctx.arc(hx, hy, tipR * 0.58, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = PALETTE.accent;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    ctx.restore();
  }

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
    const sqrtInt = Math.sqrt(Math.max(0.01, seg.intensity));
    const coreWidth = clamp(sqrtInt * s * 0.08, 1.7, s * 0.13);

    ctx.save();
    ctx.lineCap = 'round';

    // Subtle copper track wash
    ctx.strokeStyle = 'rgba(200, 67, 43, 0.14)';
    ctx.lineWidth = coreWidth * 2.25;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(hx, hy);
    ctx.stroke();

    // Crisp dashed copper classical path (#C8432B)
    const dashLen = Math.max(4.5, s * 0.11);
    const gapLen = Math.max(4.5, s * 0.11);
    const cycle = dashLen + gapLen;
    ctx.strokeStyle = PALETTE.copper;
    ctx.lineWidth = coreWidth * 0.85;
    ctx.setLineDash([dashLen, gapLen]);
    ctx.lineDashOffset = reducedMotion ? 0 : -((nowMs * 0.042) % cycle);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Discrete copper particle stream beads drifting along the decoherent beam
    const spacing = Math.max(10, s * 0.24);
    const drift = reducedMotion ? spacing * 0.5 : (nowMs * 0.042) % spacing;
    const beadR = clamp(coreWidth * 0.58, 1.6, 3.6);
    ctx.fillStyle = PALETTE.copper;
    for (let d = drift; d <= len - 1; d += spacing) {
      const px = start.x + ux * d;
      const py = start.y + uy * d;
      ctx.beginPath();
      ctx.arc(px, py, beadR, 0, Math.PI * 2);
      ctx.fill();

      // Tiny bright ceramic core on each classical particle bead
      ctx.fillStyle = 'rgba(252, 251, 248, 0.65)';
      ctx.beginPath();
      ctx.arc(px, py, beadR * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.copper;
    }

    // Leading classical packet tip while traveling
    if (progress < 0.999) {
      const tipR = Math.max(2.8, coreWidth * 0.92);
      ctx.fillStyle = PALETTE.copper;
      ctx.beginPath();
      ctx.arc(hx, hy, tipR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.board;
      ctx.beginPath();
      ctx.arc(hx, hy, tipR * 0.42, 0, Math.PI * 2);
      ctx.fill();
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

    // Aggregate intensity gate states up to playheadTick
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
        } else {
          if (ev.tick > cur.lastBlockedTick) {
            cur.lastBlockedTick = ev.tick;
          }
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
      if (cell.kind === 'wall' || cell.kind === 'thick_barrier') {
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
    // Aggregate triggered observer coils up to playheadTick
    const observerStatus = new Map<string, { triggered: boolean; pulse: number }>();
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
    }

    const dragOriginKey = state.dragPreview
      ? cellKey(state.dragPreview.from.x, state.dragPreview.from.y)
      : null;

    for (const [key, piece] of pieces.entries()) {
      const center = this.cellCenter(piece.x, piece.y);
      const isDragOrigin = key === dragOriginKey;
      const obs = observerStatus.get(key);

      drawPiece(ctx, center.x, center.y, metrics.cellSize, piece.kind, {
        fixed: piece.fixed === true,
        alpha: isDragOrigin ? 0.24 : 1,
        observerTriggered: obs?.triggered ?? false,
        observerPulse: obs?.pulse ?? 0,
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
          alpha: state.dragPreview.valid ? 0.42 : 0.28,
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
          alpha: hp.valid ? 0.56 : 0.36,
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

    // Subtle lifted shadow disc beneath the dragged instrument
    ctx.fillStyle = 'rgba(22, 24, 29, 0.12)';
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

  private renderPhaseOverlay(
    ctx: CanvasRenderingContext2D,
    solve: SolveResult,
    playheadTick: number,
    metrics: BoardMetrics,
  ): void {
    // Deduplicate active segments by spatial edge + dir + decoherence class, keeping latest tick
    const edgeMap = new Map<string, { seg: WaveSegment; progress: number }>();

    for (const seg of solve.segments) {
      if (seg.tick > playheadTick) {
        continue;
      }
      const progress = clamp(playheadTick - seg.tick, 0, 1);
      if (progress < 0.32) {
        continue;
      }
      const tagClass = seg.tag === COHERENT_TAG ? 'C' : 'O';
      const edgeKey = `${seg.from.x},${seg.from.y}->${seg.to.x},${seg.to.y}|${seg.dir}|${tagClass}`;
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
      const strokeHex = isDecoherent ? PALETTE.copper : PALETTE.accent;

      // 1. Crisp directional phase arrow near the leading midpoint of the segment
      const arrowFrac = Math.min(progress * 0.72, 0.72);
      const ax = start.x + dx * arrowFrac;
      const ay = start.y + dy * arrowFrac;
      const arrowSize = Math.max(4, s * 0.082);

      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(Math.atan2(uy, ux));
      ctx.fillStyle = strokeHex;
      ctx.beginPath();
      ctx.moveTo(arrowSize * 0.85, 0);
      ctx.lineTo(-arrowSize * 0.65, -arrowSize * 0.58);
      ctx.lineTo(-arrowSize * 0.35, 0);
      ctx.lineTo(-arrowSize * 0.65, arrowSize * 0.58);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 2. Clean instrument phase badge ('0', 'π/2', 'π', '3π/2', or 'OBS')
      const midX = (start.x + hx) * 0.5;
      const midY = (start.y + hy) * 0.5;

      // Offset slightly perpendicular to beam so the wave remains cleanly visible beneath
      const side = isDecoherent ? -1 : 1;
      const offsetDist = s * 0.21;
      let bx = midX + nx * offsetDist * side;
      let by = midY + ny * offsetDist * side;

      // If colliding with an already placed badge, try the opposite perpendicular side
      const collides = (px: number, py: number): boolean =>
        placedBadges.some((b) => Math.hypot(b.x - px, b.y - py) < minBadgeDist);

      if (collides(bx, by)) {
        const altX = midX - nx * offsetDist * side;
        const altY = midY - ny * offsetDist * side;
        if (!collides(altX, altY)) {
          bx = altX;
          by = altY;
        } else {
          continue; // Keep view clean & uncluttered on dense overlapping crossings
        }
      }

      placedBadges.push({ x: bx, y: by });

      const label = isDecoherent ? 'OBS' : formatPhaseLabel(complexPhase(seg.amp));
      const textW = ctx.measureText(label).width;
      const pillW = Math.max(fontSize * 1.65, textW + 8);
      const pillH = fontSize + 5;

      drawPillRect(ctx, bx - pillW * 0.5, by - pillH * 0.5, pillW, pillH, pillH * 0.5);
      ctx.fillStyle = 'rgba(252, 251, 248, 0.94)';
      ctx.fill();
      ctx.strokeStyle = strokeHex;
      ctx.lineWidth = 1.15;
      ctx.stroke();

      ctx.fillStyle = strokeHex;
      ctx.fillText(label, bx, by + 0.5);
    }

    ctx.restore();
  }
}
