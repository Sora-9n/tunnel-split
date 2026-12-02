import { isInBounds, type BoardConfig, type PlacedFixedCell } from '../engine';
import { PALETTE } from '../styles/palette';
import type { BoardMetrics } from './types';

const FONT_STACK = "'Inter', 'Noto Sans JP', -apple-system, BlinkMacSystemFont, sans-serif";

/**
 * Deterministic fast PRNG (Mulberry32) so ceramic micro-speckle texture is
 * consistent across redraws and resizes without ever flickering.
 */
function createSeededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function columnLabel(index: number): string {
  // Supports A-Z cleanly (11 columns => A..K)
  return String.fromCharCode(65 + (index % 26));
}

/**
 * Offscreen static cache for the architectural ceramic board, grout grid,
 * coordinate margins (A-K, 1-7), solid walls, and thick crystal barriers.
 */
export class BoardStaticCache {
  private offscreen: HTMLCanvasElement | null = null;
  private cachedBoard: BoardConfig | null = null;
  private cachedCssWidth = 0;
  private cachedCssHeight = 0;
  private cachedDpr = 0;
  private cachedCols = 0;
  private cachedRows = 0;

  public draw(
    targetCtx: CanvasRenderingContext2D,
    board: BoardConfig,
    metrics: BoardMetrics,
  ): void {
    const needsRebuild =
      !this.offscreen ||
      this.cachedBoard !== board ||
      this.cachedCssWidth !== metrics.cssWidth ||
      this.cachedCssHeight !== metrics.cssHeight ||
      this.cachedDpr !== metrics.dpr ||
      this.cachedCols !== metrics.cols ||
      this.cachedRows !== metrics.rows;

    if (needsRebuild) {
      this.rebuild(board, metrics);
    }

    if (this.offscreen) {
      targetCtx.drawImage(
        this.offscreen,
        0,
        0,
        this.offscreen.width,
        this.offscreen.height,
        0,
        0,
        metrics.cssWidth,
        metrics.cssHeight,
      );
    }
  }

  public invalidate(): void {
    this.cachedBoard = null;
  }

  public dispose(): void {
    if (this.offscreen) {
      this.offscreen.width = 0;
      this.offscreen.height = 0;
      this.offscreen = null;
    }
    this.cachedBoard = null;
  }

  private rebuild(board: BoardConfig, metrics: BoardMetrics): void {
    if (typeof document === 'undefined') {
      return;
    }
    if (!this.offscreen) {
      this.offscreen = document.createElement('canvas');
    }

    const pixelW = Math.max(1, Math.round(metrics.cssWidth * metrics.dpr));
    const pixelH = Math.max(1, Math.round(metrics.cssHeight * metrics.dpr));
    this.offscreen.width = pixelW;
    this.offscreen.height = pixelH;

    const ctx = this.offscreen.getContext('2d');
    if (!ctx) {
      return;
    }

    ctx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);

    // 1. Outer architectural ceramic surface (#EAE6DC)
    ctx.fillStyle = PALETTE.surface;
    ctx.fillRect(0, 0, metrics.cssWidth, metrics.cssHeight);

    // Subtle ceramic mineral micro-speckle on outer tray
    this.drawCeramicSpeckle(ctx, 0, 0, metrics.cssWidth, metrics.cssHeight, 0x41a7e2, 0.045, 0.0018);

    // Subtle outer hairline frame
    ctx.strokeStyle = PALETTE.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, metrics.cssWidth - 1, metrics.cssHeight - 1);

    const { originX, originY, boardWidth, boardHeight, cellSize, cols, rows } = metrics;

    // 2. Subtle architectural shadow / bezel recess framing the ceramic board
    ctx.save();
    ctx.fillStyle = 'rgba(22, 24, 29, 0.05)';
    ctx.fillRect(originX - 2, originY - 2, boardWidth + 5, boardHeight + 5);
    ctx.restore();

    // 3. Board ceramic base (#FCFBF8)
    ctx.fillStyle = PALETTE.board;
    ctx.fillRect(originX, originY, boardWidth, boardHeight);

    // Delicate ceramic micro-speckle across the board surface
    this.drawCeramicSpeckle(ctx, originX, originY, boardWidth, boardHeight, 0x9c3f11, 0.032, 0.0022);

    // 4. Identify occupied static cells so we skip bench dots on walls/barriers
    const staticCells: PlacedFixedCell[] = [];
    const occupiedStatic = new Set<string>();
    for (const cell of board.cells) {
      if (!isInBounds(cell.x, cell.y, cols, rows)) {
        continue;
      }
      if (cell.kind === 'wall' || cell.kind === 'thick_barrier') {
        staticCells.push(cell);
        occupiedStatic.add(`${cell.x},${cell.y}`);
      }
    }

    // 5. Crisp grout grid lines (#D7D2C6) + subtle optical bench alignment dots
    ctx.save();
    ctx.strokeStyle = PALETTE.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 0; c <= cols; c++) {
      const gx = Math.round(originX + c * cellSize) + 0.5;
      ctx.moveTo(gx, originY);
      ctx.lineTo(gx, originY + boardHeight);
    }
    for (let r = 0; r <= rows; r++) {
      const gy = Math.round(originY + r * cellSize) + 0.5;
      ctx.moveTo(originX, gy);
      ctx.lineTo(originX + boardWidth, gy);
    }
    ctx.stroke();

    // Subtle porcelain breadboard alignment micro-dots in empty cell centers
    const dotRadius = Math.max(1, Math.min(1.6, cellSize * 0.024));
    ctx.fillStyle = 'rgba(85, 89, 102, 0.16)';
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (occupiedStatic.has(`${c},${r}`)) {
          continue;
        }
        const cx = originX + (c + 0.5) * cellSize;
        const cy = originY + (r + 0.5) * cellSize;
        ctx.beginPath();
        ctx.arc(cx, cy, dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 6. Draw static architectural structures (walls and thick barriers)
    for (const cell of staticCells) {
      const x = originX + cell.x * cellSize;
      const y = originY + cell.y * cellSize;
      if (cell.kind === 'wall') {
        this.drawSolidWall(ctx, x, y, cellSize);
      } else if (cell.kind === 'thick_barrier') {
        this.drawThickBarrier(ctx, x, y, cellSize);
      }
    }

    // 7. Crisp outer board border frame
    ctx.save();
    ctx.strokeStyle = '#C7C1B3';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(originX - 0.5, originY - 0.5, boardWidth + 1, boardHeight + 1);
    ctx.restore();

    // 8. Fine architectural coordinate labels (A-K across top, 1-7 along left)
    this.drawCoordinateLabels(ctx, metrics);

    this.cachedBoard = board;
    this.cachedCssWidth = metrics.cssWidth;
    this.cachedCssHeight = metrics.cssHeight;
    this.cachedDpr = metrics.dpr;
    this.cachedCols = metrics.cols;
    this.cachedRows = metrics.rows;
  }

  private drawCeramicSpeckle(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    seed: number,
    maxAlpha: number,
    density: number,
  ): void {
    const area = width * height;
    const count = Math.min(2600, Math.floor(area * density));
    const rand = createSeededRandom(seed);

    ctx.save();
    for (let i = 0; i < count; i++) {
      const px = x + rand() * width;
      const py = y + rand() * height;
      const size = rand() > 0.8 ? 1.5 : 1;
      const warm = rand() > 0.5;
      const alpha = (0.35 + rand() * 0.65) * maxAlpha;
      ctx.fillStyle = warm
        ? `rgba(118, 106, 90, ${alpha.toFixed(3)})`
        : `rgba(22, 24, 29, ${(alpha * 0.7).toFixed(3)})`;
      ctx.fillRect(px, py, size, size);
    }
    ctx.restore();
  }

  private drawSolidWall(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
  ): void {
    const pad = Math.max(1, Math.round(size * 0.03));
    const rx = x + pad;
    const ry = y + pad;
    const rw = size - pad * 2;
    const rh = size - pad * 2;

    ctx.save();
    // Main matte graphite block (#22252C)
    ctx.fillStyle = PALETTE.solidWall;
    ctx.fillRect(rx, ry, rw, rh);

    // Inset bevel frame (#383C47)
    const inset = Math.max(3, Math.round(size * 0.1));
    ctx.strokeStyle = PALETTE.solidWallInner;
    ctx.lineWidth = Math.max(1.25, size * 0.035);
    ctx.strokeRect(
      rx + inset,
      ry + inset,
      Math.max(1, rw - inset * 2),
      Math.max(1, rh - inset * 2),
    );

    // Subtle top-left bevel catch-light & bottom-right shadow
    ctx.strokeStyle = 'rgba(252, 251, 248, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rx + 0.5, ry + rh - 0.5);
    ctx.lineTo(rx + 0.5, ry + 0.5);
    ctx.lineTo(rx + rw - 0.5, ry + 0.5);
    ctx.stroke();

    // Fine machined diagonal hash inside the inner recess for tactile solidity
    const innerX = rx + inset + 2;
    const innerY = ry + inset + 2;
    const innerW = Math.max(0, rw - (inset + 2) * 2);
    const innerH = Math.max(0, rh - (inset + 2) * 2);
    if (innerW > 6 && innerH > 6) {
      ctx.beginPath();
      ctx.rect(innerX, innerY, innerW, innerH);
      ctx.clip();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1;
      const step = Math.max(5, Math.round(size * 0.14));
      ctx.beginPath();
      for (let d = -innerH; d < innerW + innerH; d += step) {
        ctx.moveTo(innerX + d, innerY);
        ctx.lineTo(innerX + d - innerH, innerY + innerH);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawThickBarrier(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
  ): void {
    const pad = Math.max(1.5, Math.round(size * 0.04));
    const rx = x + pad;
    const ry = y + pad;
    const rw = size - pad * 2;
    const rh = size - pad * 2;

    ctx.save();

    // Base slate-cobalt crystal body (#343B4D)
    const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
    grad.addColorStop(0, '#3B4357');
    grad.addColorStop(0.5, PALETTE.thickBarrier);
    grad.addColorStop(1, '#2B3141');
    ctx.fillStyle = grad;
    ctx.fillRect(rx, ry, rw, rh);

    // Clip to crystal interior for vertical striations and specular facet
    ctx.save();
    ctx.beginPath();
    ctx.rect(rx + 1, ry + 1, Math.max(1, rw - 2), Math.max(1, rh - 2));
    ctx.clip();

    // Subtle crystalline diagonal facet sheen
    const sheen = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh * 0.65);
    sheen.addColorStop(0, 'rgba(200, 212, 240, 0.14)');
    sheen.addColorStop(0.45, 'rgba(200, 212, 240, 0.02)');
    sheen.addColorStop(0.55, 'rgba(200, 212, 240, 0.10)');
    sheen.addColorStop(1, 'rgba(200, 212, 240, 0.0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(rx, ry, rw, rh);

    // Fine crystal vertical lines (rgba(200, 212, 240, 0.35))
    ctx.strokeStyle = PALETTE.thickBarrierCrystal;
    ctx.lineWidth = Math.max(1, size * 0.018);
    const lineCount = 5;
    ctx.beginPath();
    for (let i = 1; i <= lineCount; i++) {
      const lx = rx + (rw * i) / (lineCount + 1);
      ctx.moveTo(lx, ry + 2);
      ctx.lineTo(lx, ry + rh - 2);
    }
    ctx.stroke();

    // Subtle horizontal lattice hairline at center
    ctx.strokeStyle = 'rgba(200, 212, 240, 0.16)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(rx + 2, ry + rh * 0.5);
    ctx.lineTo(rx + rw - 2, ry + rh * 0.5);
    ctx.stroke();

    ctx.restore();

    // Copper outer resonance-capable border (#C8432B)
    const borderWidth = Math.max(1.75, size * 0.042);
    ctx.strokeStyle = PALETTE.thickBarrierBorder;
    ctx.lineWidth = borderWidth;
    ctx.strokeRect(
      rx + borderWidth * 0.5,
      ry + borderWidth * 0.5,
      Math.max(1, rw - borderWidth),
      Math.max(1, rh - borderWidth),
    );

    // Corner precision notch accents in bright copper-ceramic tint
    const tick = Math.max(2.5, size * 0.08);
    ctx.strokeStyle = 'rgba(252, 251, 248, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    // top-left inner corner
    ctx.moveTo(rx + borderWidth + 1, ry + borderWidth + tick);
    ctx.lineTo(rx + borderWidth + 1, ry + borderWidth + 1);
    ctx.lineTo(rx + borderWidth + tick, ry + borderWidth + 1);
    ctx.stroke();

    ctx.restore();
  }

  private drawCoordinateLabels(
    ctx: CanvasRenderingContext2D,
    metrics: BoardMetrics,
  ): void {
    const { originX, originY, cellSize, cols, rows } = metrics;
    const fontSize = Math.max(9, Math.min(12, Math.round(cellSize * 0.21)));

    ctx.save();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 ${fontSize}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const labelGapTop = Math.max(11, Math.min(18, cellSize * 0.28));
    const labelGapLeft = Math.max(12, Math.min(19, cellSize * 0.3));

    // Top column labels (A - K)
    const topY = originY - labelGapTop;
    for (let c = 0; c < cols; c++) {
      const cx = originX + (c + 0.5) * cellSize;
      ctx.fillText(columnLabel(c), cx, topY);

      // Tiny architectural registration tick
      ctx.strokeStyle = 'rgba(85, 89, 102, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(cx) + 0.5, originY - 4);
      ctx.lineTo(Math.round(cx) + 0.5, originY - 1);
      ctx.stroke();
    }

    // Left row labels (1 - 7)
    const leftX = originX - labelGapLeft;
    for (let r = 0; r < rows; r++) {
      const cy = originY + (r + 0.5) * cellSize;
      ctx.fillText(String(r + 1), leftX, cy);

      ctx.strokeStyle = 'rgba(85, 89, 102, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(originX - 4, Math.round(cy) + 0.5);
      ctx.lineTo(originX - 1, Math.round(cy) + 0.5);
      ctx.stroke();
    }

    // Subtle corner origin reticle mark
    ctx.strokeStyle = 'rgba(85, 89, 102, 0.35)';
    ctx.lineWidth = 1;
    const ox = leftX;
    const oy = topY;
    const r = 2.5;
    ctx.beginPath();
    ctx.moveTo(ox - r, oy);
    ctx.lineTo(ox + r, oy);
    ctx.moveTo(ox, oy - r);
    ctx.lineTo(ox, oy + r);
    ctx.stroke();

    ctx.restore();
  }
}
