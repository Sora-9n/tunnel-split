import { isInBounds, type BoardConfig, type PlacedFixedCell } from '../engine';
import { PALETTE } from '../styles/palette';
import type { BoardMetrics } from './types';

const FONT_STACK =
  "ui-monospace, 'SFMono-Regular', 'Inter', 'Noto Sans JP', monospace";

function columnLabel(index: number): string {
  return String.fromCharCode(65 + (index % 26));
}

/**
 * Offscreen static cache for the dark sci-fi optical bench, ultra-fine slate grid,
 * coordinate margins (A-K, 1-7), dark machined solid walls, and crystalline thick barriers.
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

    // 1. Outer dark anodized optical bench bezel (#111724 with subtle top-down depth)
    const trayGrad = ctx.createLinearGradient(0, 0, 0, metrics.cssHeight);
    trayGrad.addColorStop(0, '#131A29');
    trayGrad.addColorStop(1, '#0B101A');
    ctx.fillStyle = trayGrad;
    ctx.fillRect(0, 0, metrics.cssWidth, metrics.cssHeight);

    const { originX, originY, boardWidth, boardHeight, cellSize, cols, rows } = metrics;

    // 2. Deep midnight optical bench base (#0D121D) + subtle center ambient sheen
    ctx.fillStyle = PALETTE.board;
    ctx.fillRect(originX, originY, boardWidth, boardHeight);

    const benchGlow = ctx.createRadialGradient(
      originX + boardWidth * 0.5,
      originY + boardHeight * 0.5,
      cellSize * 0.5,
      originX + boardWidth * 0.5,
      originY + boardHeight * 0.5,
      Math.max(boardWidth, boardHeight) * 0.65,
    );
    benchGlow.addColorStop(0, 'rgba(34, 211, 238, 0.035)');
    benchGlow.addColorStop(1, 'rgba(9, 13, 20, 0.25)');
    ctx.fillStyle = benchGlow;
    ctx.fillRect(originX, originY, boardWidth, boardHeight);

    // 3. Collect static walls and potential barriers
    const staticCells: PlacedFixedCell[] = [];
    const occupiedStatic = new Set<string>();
    for (const cell of board.cells) {
      if (!isInBounds(cell.x, cell.y, cols, rows)) {
        continue;
      }
      if (
        cell.kind === 'wall' ||
        cell.kind === 'barrier' ||
        cell.kind === 'high_barrier'
      ) {
        staticCells.push(cell);
        occupiedStatic.add(`${cell.x},${cell.y}`);
      }
    }

    // 4. Ultra-fine slate grid lines (rgba(148, 163, 184, 0.14)) + breadboard threaded dots
    ctx.save();
    ctx.strokeStyle = PALETTE.gridLine;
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

    // Subtle precision optical-table tapped-hole dots in open cell centers
    const dotRadius = Math.max(0.9, Math.min(1.45, cellSize * 0.022));
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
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

    // 5. Static walls and crystalline potential barriers
    for (const cell of staticCells) {
      const x = originX + cell.x * cellSize;
      const y = originY + cell.y * cellSize;
      if (cell.kind === 'wall') {
        this.drawSolidWall(ctx, x, y, cellSize);
      } else if (cell.kind === 'barrier') {
        this.drawPotentialBarrier(ctx, x, y, cellSize, 'standard');
      } else if (cell.kind === 'high_barrier') {
        this.drawPotentialBarrier(ctx, x, y, cellSize, 'high');
      }
    }

    // 6. Crisp outer optical bench perimeter hairline
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.26)';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(originX - 0.5, originY - 0.5, boardWidth + 1, boardHeight + 1);
    ctx.restore();

    // 7. Monospace lab coordinate indices (A-K, 1-7)
    this.drawCoordinateLabels(ctx, metrics);

    this.cachedBoard = board;
    this.cachedCssWidth = metrics.cssWidth;
    this.cachedCssHeight = metrics.cssHeight;
    this.cachedDpr = metrics.dpr;
    this.cachedCols = metrics.cols;
    this.cachedRows = metrics.rows;
  }

  private drawSolidWall(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
  ): void {
    const pad = Math.max(1.2, Math.round(size * 0.035));
    const rx = x + pad;
    const ry = y + pad;
    const rw = size - pad * 2;
    const rh = size - pad * 2;

    ctx.save();
    // Machined dark carbon-slate block
    const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
    grad.addColorStop(0, '#1C2639');
    grad.addColorStop(1, '#111826');
    ctx.fillStyle = grad;
    ctx.fillRect(rx, ry, rw, rh);

    // Outer subtle metallic edge
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = 1;
    ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);

    // Inset bevel recess
    const inset = Math.max(3.5, Math.round(size * 0.12));
    ctx.strokeStyle = PALETTE.solidWallInner;
    ctx.lineWidth = Math.max(1.1, size * 0.028);
    ctx.strokeRect(
      rx + inset,
      ry + inset,
      Math.max(1, rw - inset * 2),
      Math.max(1, rh - inset * 2),
    );

    // Fine diagonal shielding hatch inside recess
    const innerX = rx + inset + 2;
    const innerY = ry + inset + 2;
    const innerW = Math.max(0, rw - (inset + 2) * 2);
    const innerH = Math.max(0, rh - (inset + 2) * 2);
    if (innerW > 6 && innerH > 6) {
      ctx.beginPath();
      ctx.rect(innerX, innerY, innerW, innerH);
      ctx.clip();

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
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

  private drawPotentialBarrier(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    tier: 'standard' | 'high',
  ): void {
    const pad = Math.max(1.5, Math.round(size * (tier === 'high' ? 0.04 : 0.055)));
    const rx = x + pad;
    const ry = y + pad;
    const rw = size - pad * 2;
    const rh = size - pad * 2;

    ctx.save();

    if (tier === 'high') {
      // High Potential Barrier (V2): dense obsidian-amber double-framed crystal block
      const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
      grad.addColorStop(0, '#2A283D');
      grad.addColorStop(0.5, '#1B2236');
      grad.addColorStop(1, '#121524');
      ctx.fillStyle = grad;
      ctx.fillRect(rx, ry, rw, rh);

      ctx.save();
      ctx.beginPath();
      ctx.rect(rx + 1, ry + 1, Math.max(1, rw - 2), Math.max(1, rh - 2));
      ctx.clip();

      const sheen = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh * 0.8);
      sheen.addColorStop(0, 'rgba(245, 158, 11, 0.24)');
      sheen.addColorStop(0.45, 'rgba(245, 158, 11, 0.04)');
      sheen.addColorStop(0.6, 'rgba(244, 63, 94, 0.12)');
      sheen.addColorStop(1, 'rgba(245, 158, 11, 0.06)');
      ctx.fillStyle = sheen;
      ctx.fillRect(rx, ry, rw, rh);

      // 5 dense high-potential amber/ice crystal strata
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
      ctx.lineWidth = Math.max(1.1, size * 0.02);
      const lineCount = 5;
      ctx.beginPath();
      for (let i = 1; i <= lineCount; i++) {
        const lx = rx + (rw * i) / (lineCount + 1);
        ctx.moveTo(lx, ry + 2);
        ctx.lineTo(lx, ry + rh - 2);
      }
      ctx.stroke();

      // Horizontal dense potential lattice bars (2 rows)
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.28)';
      ctx.lineWidth = Math.max(0.9, size * 0.015);
      ctx.beginPath();
      ctx.moveTo(rx + 2, ry + rh * 0.34);
      ctx.lineTo(rx + rw - 2, ry + rh * 0.34);
      ctx.moveTo(rx + 2, ry + rh * 0.66);
      ctx.lineTo(rx + rw - 2, ry + rh * 0.66);
      ctx.stroke();
      ctx.restore();

      // Inner reinforced containment bevel
      const innerInset = Math.max(3.5, size * 0.1);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(
        rx + innerInset,
        ry + innerInset,
        Math.max(1, rw - innerInset * 2),
        Math.max(1, rh - innerInset * 2),
      );

      // Bold glowing amber outer barrier frame
      const borderWidth = Math.max(2.0, size * 0.045);
      ctx.shadowColor = 'rgba(245, 158, 11, 0.55)';
      ctx.shadowBlur = 7;
      ctx.strokeStyle = PALETTE.thickBarrierBorder;
      ctx.lineWidth = borderWidth;
      ctx.strokeRect(
        rx + borderWidth * 0.5,
        ry + borderWidth * 0.5,
        Math.max(1, rw - borderWidth),
        Math.max(1, rh - borderWidth),
      );
      ctx.shadowBlur = 0;

      // Crisp corner clamping caps
      const cap = Math.max(4, size * 0.12);
      ctx.fillStyle = '#FCD34D';
      ctx.fillRect(rx, ry, cap, 2);
      ctx.fillRect(rx, ry, 2, cap);
      ctx.fillRect(rx + rw - cap, ry + rh - 2, cap, 2);
      ctx.fillRect(rx + rw - 2, ry + rh - cap, 2, cap);
    } else {
      // Standard Potential Barrier (V1): lighter translucent cyan-glass barrier
      const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
      grad.addColorStop(0, 'rgba(34, 211, 238, 0.2)');
      grad.addColorStop(0.5, 'rgba(18, 34, 56, 0.66)');
      grad.addColorStop(1, 'rgba(13, 24, 42, 0.78)');
      ctx.fillStyle = grad;
      ctx.fillRect(rx, ry, rw, rh);

      ctx.save();
      ctx.beginPath();
      ctx.rect(rx + 1, ry + 1, Math.max(1, rw - 2), Math.max(1, rh - 2));
      ctx.clip();

      const sheen = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh * 0.7);
      sheen.addColorStop(0, 'rgba(103, 232, 249, 0.22)');
      sheen.addColorStop(0.5, 'rgba(34, 211, 238, 0.04)');
      sheen.addColorStop(1, 'rgba(34, 211, 238, 0.12)');
      ctx.fillStyle = sheen;
      ctx.fillRect(rx, ry, rw, rh);

      // 3 airy cyan crystal strata signaling partial E1 tunneling / full E2 transmission
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.36)';
      ctx.lineWidth = Math.max(1, size * 0.017);
      const lineCount = 3;
      ctx.beginPath();
      for (let i = 1; i <= lineCount; i++) {
        const lx = rx + (rw * i) / (lineCount + 1);
        ctx.moveTo(lx, ry + 3);
        ctx.lineTo(lx, ry + rh - 3);
      }
      ctx.stroke();

      // Subtle dashed center plane (tunnelable semi-barrier cue)
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
      ctx.lineWidth = 0.85;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(rx + 3, ry + rh * 0.5);
      ctx.lineTo(rx + rw - 3, ry + rh * 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      const borderWidth = Math.max(1.4, size * 0.032);
      ctx.shadowColor = 'rgba(34, 211, 238, 0.42)';
      ctx.shadowBlur = 5;
      ctx.strokeStyle = PALETTE.accent;
      ctx.lineWidth = borderWidth;
      ctx.strokeRect(
        rx + borderWidth * 0.5,
        ry + borderWidth * 0.5,
        Math.max(1, rw - borderWidth),
        Math.max(1, rh - borderWidth),
      );
      ctx.shadowBlur = 0;
    }

    // Precision tier micro-label (V1 vs V2)
    if (size >= 34) {
      const label = tier === 'high' ? 'V2' : 'V1';
      const fontSize = Math.max(7, Math.min(9.5, Math.round(size * 0.15)));
      ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle =
        tier === 'high' ? 'rgba(253, 224, 71, 0.86)' : 'rgba(165, 243, 252, 0.8)';
      ctx.fillText(label, rx + rw - Math.max(3, size * 0.07), ry + Math.max(2.5, size * 0.06));
    }

    ctx.restore();
  }

  private drawCoordinateLabels(
    ctx: CanvasRenderingContext2D,
    metrics: BoardMetrics,
  ): void {
    const { originX, originY, cellSize, cols, rows } = metrics;
    const fontSize = Math.max(9, Math.min(11.5, Math.round(cellSize * 0.19)));

    ctx.save();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.font = `600 ${fontSize}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const labelGapTop = Math.max(11, Math.min(18, cellSize * 0.28));
    const labelGapLeft = Math.max(12, Math.min(19, cellSize * 0.3));

    const topY = originY - labelGapTop;
    for (let c = 0; c < cols; c++) {
      const cx = originX + (c + 0.5) * cellSize;
      ctx.fillText(columnLabel(c), cx, topY);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(cx) + 0.5, originY - 4);
      ctx.lineTo(Math.round(cx) + 0.5, originY - 1);
      ctx.stroke();
    }

    const leftX = originX - labelGapLeft;
    for (let r = 0; r < rows; r++) {
      const cy = originY + (r + 0.5) * cellSize;
      ctx.fillText(String(r + 1), leftX, cy);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(originX - 4, Math.round(cy) + 0.5);
      ctx.lineTo(originX - 1, Math.round(cy) + 0.5);
      ctx.stroke();
    }

    // Precision origin crosshair
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
    ctx.lineWidth = 1;
    const r = 2.5;
    ctx.beginPath();
    ctx.moveTo(leftX - r, topY);
    ctx.lineTo(leftX + r, topY);
    ctx.moveTo(leftX, topY - r);
    ctx.lineTo(leftX, topY + r);
    ctx.stroke();

    ctx.restore();
  }
}
