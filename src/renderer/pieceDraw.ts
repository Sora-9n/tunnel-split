import {
  DEFAULT_DARK_MAX_INTENSITY,
  DEFAULT_INTENSITY_GATE_THRESHOLD,
  FLOAT_EPS,
  type Coord,
  type Dir,
  type PieceKind,
} from '../engine';
import { PALETTE } from '../styles/palette';

const FONT_STACK = "'Inter', 'Noto Sans JP', -apple-system, BlinkMacSystemFont, sans-serif";

export interface PieceDrawOptions {
  readonly fixed?: boolean;
  readonly alpha?: number;
  readonly tint?: 'none' | 'valid' | 'invalid';
  readonly observerTriggered?: boolean;
  readonly observerPulse?: number; // 0..1 recent trigger intensity
  readonly nowMs?: number;
  readonly reducedMotion?: boolean;
}

export interface DetectorVisualState {
  readonly currentIntensity: number;
  readonly satisfied: boolean;
  readonly alert: boolean;
  readonly playbackState: 'idle' | 'running' | 'completed';
}

export interface GateVisualState {
  readonly opened: boolean;
  readonly openProgress: number; // 0..1 animated shutter opening
  readonly blockFlash: number; // 0..1 decaying copper block flash
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function dirToAngle(dir: Dir): number {
  switch (dir) {
    case 'E':
      return 0;
    case 'S':
      return Math.PI * 0.5;
    case 'W':
      return Math.PI;
    case 'N':
      return -Math.PI * 0.5;
  }
}

function drawRoundedRectPath(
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
 * Recessed ceramic mounting plate (#ECE8DF) with subtle inset bezel
 * and 4 miniature metallic corner rivets for fixed optical mounts.
 */
export function drawRecessedPlate(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
): void {
  const inset = Math.max(2.5, cellSize * 0.06);
  const w = cellSize - inset * 2;
  const h = cellSize - inset * 2;
  const x = cx - w * 0.5;
  const y = cy - h * 0.5;
  const radius = Math.max(2.5, cellSize * 0.06);

  ctx.save();
  // Recessed plate surface (#ECE8DF)
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = PALETTE.fixedPiecePlate;
  ctx.fill();

  // Subtle recessed border
  ctx.strokeStyle = '#CFC8BA';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Top-left inner shadow line for recessed depth
  ctx.strokeStyle = 'rgba(22, 24, 29, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + radius, y + 1);
  ctx.lineTo(x + w - radius, y + 1);
  ctx.moveTo(x + 1, y + radius);
  ctx.lineTo(x + 1, y + h - radius);
  ctx.stroke();

  // 4 tiny machined corner rivets
  const rivetOffset = Math.max(4, cellSize * 0.115);
  const rivetR = Math.max(1.2, Math.min(2.1, cellSize * 0.032));
  const corners: readonly [number, number][] = [
    [x + rivetOffset, y + rivetOffset],
    [x + w - rivetOffset, y + rivetOffset],
    [x + rivetOffset, y + h - rivetOffset],
    [x + w - rivetOffset, y + h - rivetOffset],
  ];

  for (const [rx, ry] of corners) {
    ctx.beginPath();
    ctx.arc(rx, ry, rivetR, 0, Math.PI * 2);
    ctx.fillStyle = '#9EA3AE';
    ctx.fill();
    ctx.strokeStyle = 'rgba(22, 24, 29, 0.25)';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // Specular pinpoint on rivet
    ctx.beginPath();
    ctx.arc(rx - rivetR * 0.3, ry - rivetR * 0.3, rivetR * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.board;
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Architectural cobalt corner brackets for the currently selected cell.
 */
export function drawSelectedCellFrame(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  nowMs: number,
  reducedMotion: boolean,
): void {
  const half = cellSize * 0.5 - 2;
  const arm = Math.max(6, cellSize * 0.22);
  const pulse = reducedMotion ? 1 : 0.78 + 0.22 * Math.sin(nowMs * 0.005);

  ctx.save();
  ctx.strokeStyle = PALETTE.accent;
  ctx.globalAlpha = pulse;
  ctx.lineWidth = Math.max(1.75, cellSize * 0.036);
  ctx.lineCap = 'square';

  ctx.beginPath();
  // Top-left
  ctx.moveTo(cx - half, cy - half + arm);
  ctx.lineTo(cx - half, cy - half);
  ctx.lineTo(cx - half + arm, cy - half);
  // Top-right
  ctx.moveTo(cx + half - arm, cy - half);
  ctx.lineTo(cx + half, cy - half);
  ctx.lineTo(cx + half, cy - half + arm);
  // Bottom-right
  ctx.moveTo(cx + half, cy + half - arm);
  ctx.lineTo(cx + half, cy + half);
  ctx.lineTo(cx + half - arm, cy + half);
  // Bottom-left
  ctx.moveTo(cx - half + arm, cy + half);
  ctx.lineTo(cx - half, cy + half);
  ctx.lineTo(cx - half, cy + half - arm);
  ctx.stroke();

  ctx.restore();
}

/**
 * Cell highlight border for hover or drag target placement validity.
 */
export function drawPlacementCellHighlight(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  valid: boolean,
): void {
  const pad = 2.5;
  const size = cellSize - pad * 2;
  const x = cx - size * 0.5;
  const y = cy - size * 0.5;

  ctx.save();
  if (valid) {
    ctx.fillStyle = 'rgba(27, 73, 196, 0.06)';
    ctx.strokeStyle = 'rgba(27, 73, 196, 0.55)';
    ctx.setLineDash([4, 3]);
  } else {
    ctx.fillStyle = 'rgba(200, 67, 43, 0.09)';
    ctx.strokeStyle = 'rgba(200, 67, 43, 0.72)';
    ctx.setLineDash([3, 3]);
  }
  ctx.lineWidth = 1.5;
  drawRoundedRectPath(ctx, x, y, size, size, 4);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Subtle dashed copper-cobalt resonance space guide spanning the 1-tile empty
 * cavity between a resonance plate and a thick barrier.
 */
export function drawResonanceGuide(
  ctx: CanvasRenderingContext2D,
  plateCenter: Coord,
  gapCenter: Coord,
  barrierCenter: Coord,
  orientation: 'h' | 'v',
  cellSize: number,
  isPreview: boolean,
  nowMs: number,
  reducedMotion: boolean,
): void {
  const half = cellSize * 0.44;
  const dashOffset = reducedMotion ? 0 : -(nowMs * 0.018);

  ctx.save();

  // Soft cavity zone tint inside the 1-tile empty gap
  const gx = gapCenter.x - half;
  const gy = gapCenter.y - half;
  const gSize = half * 2;
  drawRoundedRectPath(ctx, gx, gy, gSize, gSize, 4);
  ctx.fillStyle = isPreview
    ? 'rgba(27, 73, 196, 0.085)'
    : 'rgba(27, 73, 196, 0.045)';
  ctx.fill();

  // Dashed outer copper-cobalt cavity frame
  ctx.strokeStyle = isPreview
    ? 'rgba(200, 67, 43, 0.65)'
    : 'rgba(200, 67, 43, 0.36)';
  ctx.lineWidth = isPreview ? 1.5 : 1.15;
  ctx.setLineDash([4, 3]);
  ctx.lineDashOffset = dashOffset;
  ctx.stroke();

  // Cobalt twin coupling guide rails spanning from plate across gap to barrier face
  const dirX = Math.sign(barrierCenter.x - plateCenter.x);
  const dirY = Math.sign(barrierCenter.y - plateCenter.y);
  const startX = plateCenter.x + dirX * cellSize * 0.24;
  const startY = plateCenter.y + dirY * cellSize * 0.24;
  const endX = barrierCenter.x - dirX * cellSize * 0.44;
  const endY = barrierCenter.y - dirY * cellSize * 0.44;

  const perpX = orientation === 'h' ? 0 : 1;
  const perpY = orientation === 'h' ? 1 : 0;
  const railSpread = cellSize * 0.22;

  ctx.strokeStyle = isPreview
    ? 'rgba(27, 73, 196, 0.72)'
    : 'rgba(27, 73, 196, 0.42)';
  ctx.lineWidth = isPreview ? 1.4 : 1.1;
  ctx.setLineDash([5, 4]);
  ctx.lineDashOffset = -dashOffset;

  ctx.beginPath();
  ctx.moveTo(startX + perpX * railSpread, startY + perpY * railSpread);
  ctx.lineTo(endX + perpX * railSpread, endY + perpY * railSpread);
  ctx.moveTo(startX - perpX * railSpread, startY - perpY * railSpread);
  ctx.lineTo(endX - perpX * railSpread, endY - perpY * railSpread);
  ctx.stroke();

  // Centerline node indicator inside the 1-tile cavity
  ctx.setLineDash([]);
  const nodeR = Math.max(2, cellSize * 0.045);
  ctx.fillStyle = isPreview
    ? 'rgba(27, 73, 196, 0.55)'
    : 'rgba(27, 73, 196, 0.3)';
  ctx.beginPath();
  ctx.arc(gapCenter.x, gapCenter.y, nodeR, 0, Math.PI * 2);
  ctx.fill();

  // Subtle tick lines showing cavity resonance symmetry
  const tickLen = cellSize * 0.14;
  ctx.strokeStyle = isPreview
    ? 'rgba(200, 67, 43, 0.55)'
    : 'rgba(200, 67, 43, 0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(gapCenter.x - perpX * tickLen, gapCenter.y - perpY * tickLen);
  ctx.lineTo(gapCenter.x + perpX * tickLen, gapCenter.y + perpY * tickLen);
  ctx.stroke();

  ctx.restore();
}

/**
 * Precision brass/copper & cobalt optical collimator emitter pointing in `dir`.
 */
export function drawEmitter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  dir: Dir,
  active: boolean,
  nowMs: number,
  reducedMotion: boolean,
): void {
  drawRecessedPlate(ctx, cx, cy, cellSize);

  const angle = dirToAngle(dir);
  const s = cellSize;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Subtle active collimator emission aura at nozzle mouth
  if (active) {
    const pulse = reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(nowMs * 0.008);
    const glow = ctx.createRadialGradient(
      s * 0.36,
      0,
      s * 0.02,
      s * 0.36,
      0,
      s * 0.24,
    );
    glow.addColorStop(0, `rgba(27, 73, 196, ${(0.45 * pulse).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(27, 73, 196, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(s * 0.36, 0, s * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rear graphite cylindrical housing
  const bodyW = s * 0.4;
  const bodyH = s * 0.42;
  drawRoundedRectPath(ctx, -s * 0.32, -bodyH * 0.5, bodyW, bodyH, s * 0.08);
  ctx.fillStyle = PALETTE.solidWall;
  ctx.fill();
  ctx.strokeStyle = PALETTE.solidWallInner;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Precision tapered brass/copper collimator barrel
  ctx.beginPath();
  ctx.moveTo(s * 0.04, -s * 0.18);
  ctx.lineTo(s * 0.34, -s * 0.11);
  ctx.lineTo(s * 0.34, s * 0.11);
  ctx.lineTo(s * 0.04, s * 0.18);
  ctx.closePath();
  const barrelGrad = ctx.createLinearGradient(0, -s * 0.18, 0, s * 0.18);
  barrelGrad.addColorStop(0, '#D99B52');
  barrelGrad.addColorStop(0.35, '#B67B35');
  barrelGrad.addColorStop(0.7, '#C8432B');
  barrelGrad.addColorStop(1, '#7D3222');
  ctx.fillStyle = barrelGrad;
  ctx.fill();
  ctx.strokeStyle = '#5C291C';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Copper-brass retaining collar ring
  ctx.fillStyle = PALETTE.copper;
  ctx.fillRect(s * 0.02, -s * 0.21, s * 0.065, s * 0.42);

  // Cobalt optical emitter lens core at center & nozzle tip
  ctx.beginPath();
  ctx.arc(-s * 0.11, 0, s * 0.115, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.accent;
  ctx.fill();
  ctx.strokeStyle = PALETTE.mirrorHighlight;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Specular lens glint
  ctx.beginPath();
  ctx.arc(-s * 0.145, -s * 0.035, s * 0.036, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(252, 251, 248, 0.85)';
  ctx.fill();

  // Bright cobalt aperture slit at nozzle tip
  ctx.fillStyle = active ? '#4D7FFF' : PALETTE.accent;
  ctx.fillRect(s * 0.32, -s * 0.085, s * 0.045, s * 0.17);

  ctx.restore();
}

/**
 * Concentric optical target detector with real-time intensity progress ring
 * (fills to viridian #0F7A52 + soft glow when satisfied) and crisp % target label.
 */
export function drawDetector(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  targetIntensity: number,
  visual: DetectorVisualState,
  nowMs: number,
  reducedMotion: boolean,
): void {
  drawRecessedPlate(ctx, cx, cy, cellSize);

  const s = cellSize;
  const outerR = s * 0.34;
  const ringR = s * 0.28;
  const innerR = s * 0.2;
  const ringWidth = Math.max(2.6, s * 0.068);

  const ratio =
    targetIntensity > FLOAT_EPS
      ? clamp(visual.currentIntensity / targetIntensity, 0, 1)
      : visual.satisfied
        ? 1
        : 0;

  ctx.save();

  // Soft viridian satisfaction aura across the ceramic cell
  if (visual.satisfied && visual.playbackState !== 'idle') {
    const pulse = reducedMotion ? 1 : 0.9 + 0.1 * Math.sin(nowMs * 0.005);
    const pad = s * 0.06;
    drawRoundedRectPath(
      ctx,
      cx - s * 0.5 + pad,
      cy - s * 0.5 + pad,
      s - pad * 2,
      s - pad * 2,
      Math.max(2.5, s * 0.06),
    );
    ctx.fillStyle = PALETTE.viridianSoft;
    ctx.fill();

    // Soft radial viridian halo behind concentric target
    const halo = ctx.createRadialGradient(cx, cy, innerR * 0.4, cx, cy, outerR * 1.25);
    halo.addColorStop(0, `rgba(15, 122, 82, ${(0.22 * pulse).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(15, 122, 82, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 1.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer machined bezel ring
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.board;
  ctx.fill();
  ctx.strokeStyle =
    visual.satisfied && visual.playbackState !== 'idle'
      ? PALETTE.viridian
      : '#B7B1A3';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Background track for intensity progress ring
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(85, 89, 102, 0.18)';
  ctx.lineWidth = ringWidth;
  ctx.stroke();

  // Real-time intensity progress arc (cobalt building -> viridian satisfied)
  if (visual.playbackState !== 'idle' && ratio > 0.001) {
    const startAngle = -Math.PI * 0.5;
    const endAngle = startAngle + Math.PI * 2 * ratio;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, startAngle, endAngle);
    ctx.strokeStyle = visual.satisfied ? PALETTE.viridian : PALETTE.accent;
    ctx.lineWidth = ringWidth;
    ctx.lineCap = ratio >= 0.999 ? 'butt' : 'round';
    ctx.stroke();
  }

  // Inner concentric optical dish
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fillStyle =
    visual.satisfied && visual.playbackState !== 'idle'
      ? 'rgba(15, 122, 82, 0.14)'
      : PALETTE.board;
  ctx.fill();
  ctx.strokeStyle =
    visual.satisfied && visual.playbackState !== 'idle'
      ? 'rgba(15, 122, 82, 0.45)'
      : 'rgba(85, 89, 102, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Cardinal crosshair ticks on outer bezel
  ctx.strokeStyle = 'rgba(85, 89, 102, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.moveTo(cx + Math.cos(a) * (outerR - 2.5), cy + Math.sin(a) * (outerR - 2.5));
    ctx.lineTo(cx + Math.cos(a) * (outerR + 2), cy + Math.sin(a) * (outerR + 2));
  }
  ctx.stroke();

  // Crisp target percentage label
  const targetPct = Math.round(targetIntensity * 100);
  const label = `${targetPct}%`;
  const fontSize = Math.max(8, Math.min(13, Math.round(s * (targetPct >= 100 ? 0.175 : 0.195))));
  ctx.fillStyle =
    visual.satisfied && visual.playbackState !== 'idle'
      ? PALETTE.viridian
      : PALETTE.ink;
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + 0.5);

  ctx.restore();
}

/**
 * Dark-ringed null port (0% target): turns viridian when 0% satisfied
 * during/after run, or vivid copper alert #C8432B if hit with excess intensity.
 */
export function drawDarkDetector(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  maxIntensity: number | undefined,
  visual: DetectorVisualState,
  nowMs: number,
  reducedMotion: boolean,
): void {
  drawRecessedPlate(ctx, cx, cy, cellSize);

  const s = cellSize;
  const outerR = s * 0.34;
  const innerR = s * 0.215;
  const ringWidth = Math.max(3, s * 0.082);
  const isAlert = visual.playbackState !== 'idle' && visual.alert;
  const isSatisfied = visual.playbackState !== 'idle' && !visual.alert && visual.satisfied;

  ctx.save();

  // Cell state wash
  const pad = s * 0.06;
  if (isAlert) {
    const pulse = reducedMotion ? 1 : 0.72 + 0.28 * Math.sin(nowMs * 0.012);
    drawRoundedRectPath(
      ctx,
      cx - s * 0.5 + pad,
      cy - s * 0.5 + pad,
      s - pad * 2,
      s - pad * 2,
      Math.max(2.5, s * 0.06),
    );
    ctx.fillStyle = `rgba(200, 67, 43, ${(0.16 * pulse).toFixed(3)})`;
    ctx.fill();
  } else if (isSatisfied) {
    drawRoundedRectPath(
      ctx,
      cx - s * 0.5 + pad,
      cy - s * 0.5 + pad,
      s - pad * 2,
      s - pad * 2,
      Math.max(2.5, s * 0.06),
    );
    ctx.fillStyle = PALETTE.viridianSoft;
    ctx.fill();
  }

  // Dark null-port outer ring
  ctx.beginPath();
  ctx.arc(cx, cy, outerR - ringWidth * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = '#1D2027';
  ctx.fill();
  ctx.strokeStyle = isAlert
    ? PALETTE.copper
    : isSatisfied
      ? PALETTE.viridian
      : PALETTE.solidWall;
  ctx.lineWidth = ringWidth;
  ctx.stroke();

  // Fine outer crisp trim ring
  ctx.beginPath();
  ctx.arc(cx, cy, outerR + 0.5, 0, Math.PI * 2);
  ctx.strokeStyle = isAlert
    ? PALETTE.copper
    : isSatisfied
      ? PALETTE.viridian
      : PALETTE.solidWallInner;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Inner dark void cavity
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fillStyle = isAlert ? '#3B1914' : '#262A33';
  ctx.fill();
  ctx.strokeStyle = isAlert
    ? 'rgba(200, 67, 43, 0.7)'
    : isSatisfied
      ? 'rgba(15, 122, 82, 0.65)'
      : 'rgba(184, 189, 201, 0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Null cross-slit accent marks
  const slashR = innerR * 0.82;
  ctx.strokeStyle = isAlert
    ? 'rgba(200, 67, 43, 0.45)'
    : isSatisfied
      ? 'rgba(15, 122, 82, 0.4)'
      : 'rgba(184, 189, 201, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - slashR, cy - slashR);
  ctx.lineTo(cx + slashR, cy + slashR);
  ctx.stroke();

  // Crisp "0%" (or max threshold if > 5%) target label
  const maxVal = maxIntensity ?? DEFAULT_DARK_MAX_INTENSITY;
  const label = maxVal <= 0.05 + FLOAT_EPS ? '0%' : `≤${Math.round(maxVal * 100)}%`;
  const fontSize = Math.max(8, Math.min(12.5, Math.round(s * 0.19)));
  ctx.fillStyle = isAlert
    ? '#FF8A75'
    : isSatisfied
      ? '#4CE0A3'
      : PALETTE.board;
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + 0.5);

  ctx.restore();
}

/**
 * Precision copper/cobalt aperture slit intensity gate with threshold badge.
 * Animates open (viridian) when opened, flashes copper block when denied.
 */
export function drawIntensityGate(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  threshold: number | undefined,
  allowedDirs: readonly Dir[] | undefined,
  gateState: GateVisualState,
  nowMs: number,
  reducedMotion: boolean,
): void {
  drawRecessedPlate(ctx, cx, cy, cellSize);

  const s = cellSize;
  const thresh = threshold ?? DEFAULT_INTENSITY_GATE_THRESHOLD;
  const openT = reducedMotion ? (gateState.opened ? 1 : 0) : gateState.openProgress;
  const flash = gateState.blockFlash;

  // Determine slit orientation: if strictly vertical beams (N/S), jaws slide horizontally;
  // default (or E/W beams) jaws slide vertically leaving a horizontal beam channel when open.
  const verticalBeamOnly =
    allowedDirs !== undefined &&
    allowedDirs.length > 0 &&
    allowedDirs.every((d) => d === 'N' || d === 'S');

  ctx.save();

  // State background wash
  const pad = s * 0.06;
  if (gateState.opened && openT > 0.05) {
    drawRoundedRectPath(
      ctx,
      cx - s * 0.5 + pad,
      cy - s * 0.5 + pad,
      s - pad * 2,
      s - pad * 2,
      Math.max(2.5, s * 0.06),
    );
    ctx.fillStyle = PALETTE.viridianSoft;
    ctx.fill();
  } else if (flash > 0.02) {
    drawRoundedRectPath(
      ctx,
      cx - s * 0.5 + pad,
      cy - s * 0.5 + pad,
      s - pad * 2,
      s - pad * 2,
      Math.max(2.5, s * 0.06),
    );
    ctx.fillStyle = `rgba(200, 67, 43, ${(0.24 * flash).toFixed(3)})`;
    ctx.fill();
  }

  ctx.save();
  ctx.translate(cx, cy);
  if (verticalBeamOnly) {
    ctx.rotate(Math.PI * 0.5);
  }

  const housingW = s * 0.3;
  const housingH = s * 0.72;
  const jawMaxH = s * 0.31;
  const gapMin = s * 0.04;
  const gapMax = s * 0.38;
  const currentGap = gapMin + (gapMax - gapMin) * openT;

  // Precision aperture rail frame (cobalt/graphite)
  ctx.strokeStyle = gateState.opened
    ? PALETTE.viridian
    : flash > 0.05
      ? PALETTE.copper
      : PALETTE.accent;
  ctx.lineWidth = Math.max(1.5, s * 0.032);
  ctx.strokeRect(-housingW * 0.5, -housingH * 0.5, housingW, housingH);

  // Top and bottom sliding shutter jaws
  const jawColor = gateState.opened
    ? PALETTE.viridian
    : flash > 0.05
      ? PALETTE.copper
      : PALETTE.solidWall;
  const jawTrim = gateState.opened
    ? '#4CE0A3'
    : flash > 0.05
      ? '#FF8A75'
      : PALETTE.copper;

  const topJawBottom = -currentGap * 0.5;
  const topJawTop = Math.max(-housingH * 0.5 + 1.5, topJawBottom - jawMaxH);
  const topJawH = Math.max(2, topJawBottom - topJawTop);

  const botJawTop = currentGap * 0.5;
  const botJawBottom = Math.min(housingH * 0.5 - 1.5, botJawTop + jawMaxH);
  const botJawH = Math.max(2, botJawBottom - botJawTop);

  const jawW = housingW - 3;
  ctx.fillStyle = jawColor;
  ctx.fillRect(-jawW * 0.5, topJawTop, jawW, topJawH);
  ctx.fillRect(-jawW * 0.5, botJawTop, jawW, botJawH);

  // Precision copper/viridian aperture lip edges
  ctx.fillStyle = jawTrim;
  const lipH = Math.max(1.6, s * 0.035);
  ctx.fillRect(-jawW * 0.5, topJawBottom - lipH, jawW, lipH);
  ctx.fillRect(-jawW * 0.5, botJawTop, jawW, lipH);

  // Flashing copper block bar across slit when denied
  if (flash > 0.02 && !gateState.opened) {
    const pulse = reducedMotion ? 1 : 0.75 + 0.25 * Math.sin(nowMs * 0.03);
    ctx.strokeStyle = `rgba(200, 67, 43, ${(flash * pulse).toFixed(3)})`;
    ctx.lineWidth = Math.max(2.5, s * 0.06);
    ctx.beginPath();
    ctx.moveTo(0, -housingH * 0.44);
    ctx.lineTo(0, housingH * 0.44);
    ctx.stroke();
  }

  // Open channel subtle viridian glow
  if (gateState.opened && openT > 0.2) {
    ctx.fillStyle = `rgba(15, 122, 82, ${(0.22 * openT).toFixed(3)})`;
    ctx.fillRect(-housingW * 0.42, -currentGap * 0.5, housingW * 0.84, currentGap);
  }

  ctx.restore();

  // Crisp threshold badge pill (e.g. "≥85%") pinned cleanly at lower edge
  const badgeText = `≥${Math.round(thresh * 100)}%`;
  const fontSize = Math.max(7.5, Math.min(10.5, Math.round(s * 0.16)));
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  const textMetrics = ctx.measureText(badgeText);
  const pillW = Math.min(s * 0.84, textMetrics.width + Math.max(7, s * 0.14));
  const pillH = fontSize + Math.max(4, s * 0.075);
  const pillX = cx - pillW * 0.5;
  const pillY = cy + s * 0.24 - pillH * 0.5;

  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH * 0.5);
  ctx.fillStyle = PALETTE.board;
  ctx.fill();
  ctx.strokeStyle = gateState.opened
    ? PALETTE.viridian
    : flash > 0.05
      ? PALETTE.copper
      : PALETTE.border;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.fillStyle = gateState.opened
    ? PALETTE.viridian
    : flash > 0.05
      ? PALETTE.copper
      : PALETTE.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, cx, pillY + pillH * 0.5 + 0.5);

  ctx.restore();
}

/**
 * Draw any playable or fixed optical instrument piece centered at (cx, cy).
 */
export function drawPiece(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  kind: PieceKind,
  opts: PieceDrawOptions = {},
): void {
  const {
    fixed = false,
    alpha = 1,
    tint = 'none',
    observerTriggered = false,
    observerPulse = 0,
    nowMs = 0,
    reducedMotion = false,
  } = opts;

  ctx.save();
  ctx.globalAlpha = alpha;

  if (fixed) {
    drawRecessedPlate(ctx, cx, cy, cellSize);
  }

  switch (kind) {
    case 'mirror_slash':
      drawNormalMirror(ctx, cx, cy, cellSize, 'slash');
      break;
    case 'mirror_backslash':
      drawNormalMirror(ctx, cx, cy, cellSize, 'backslash');
      break;
    case 'splitter_slash':
      drawTunnelMirror(ctx, cx, cy, cellSize, 'slash');
      break;
    case 'splitter_backslash':
      drawTunnelMirror(ctx, cx, cy, cellSize, 'backslash');
      break;
    case 'res_v':
      drawResonancePlate(ctx, cx, cy, cellSize, 'v');
      break;
    case 'res_h':
      drawResonancePlate(ctx, cx, cy, cellSize, 'h');
      break;
    case 'phase_shifter':
      drawPhaseShifter(ctx, cx, cy, cellSize);
      break;
    case 'observer':
      drawObserver(ctx, cx, cy, cellSize, observerTriggered, observerPulse, nowMs, reducedMotion);
      break;
  }

  // Optional ghost validity overlay tint (used on hover/drag previews)
  if (tint === 'invalid') {
    const r = cellSize * 0.16;
    ctx.strokeStyle = PALETTE.copper;
    ctx.lineWidth = Math.max(1.8, cellSize * 0.04);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r, cy - r);
    ctx.lineTo(cx + r, cy + r);
    ctx.moveTo(cx + r, cy - r);
    ctx.lineTo(cx - r, cy + r);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Normal mirror ('/' or '\'): graphite optical housing + bright reflective blade (#B8BDC9).
 */
function drawNormalMirror(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  orientation: 'slash' | 'backslash',
): void {
  // '/' runs bottom-left to top-right (-45°), '\' runs top-left to bottom-right (+45°)
  const angle = orientation === 'slash' ? -Math.PI * 0.25 : Math.PI * 0.25;
  const len = s * 0.72;
  const thick = Math.max(5.5, s * 0.13);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Subtle architectural drop shadow on ceramic bench
  ctx.fillStyle = 'rgba(22, 24, 29, 0.14)';
  drawRoundedRectPath(ctx, -len * 0.5 + 1.2, -thick * 0.5 + 1.8, len, thick, 2.5);
  ctx.fill();

  // Matte graphite backing housing (#22252C)
  drawRoundedRectPath(ctx, -len * 0.5, -thick * 0.5, len, thick, 2.5);
  ctx.fillStyle = PALETTE.solidWall;
  ctx.fill();

  // Bright reflective silver-steel mirror blade (#B8BDC9) along both optical faces
  const bladeH = Math.max(2.2, thick * 0.42);
  ctx.fillStyle = PALETTE.mirrorHighlight;
  ctx.fillRect(-len * 0.44, -bladeH * 0.5, len * 0.88, bladeH);

  // Crisp specular white-porcelain reflection glint line
  ctx.fillStyle = PALETTE.board;
  ctx.fillRect(-len * 0.36, -bladeH * 0.32, len * 0.72, Math.max(1, bladeH * 0.34));

  // Machined graphite end-caps
  const capW = Math.max(3, s * 0.065);
  ctx.fillStyle = PALETTE.solidWallInner;
  ctx.fillRect(-len * 0.5, -thick * 0.58, capW, thick * 1.16);
  ctx.fillRect(len * 0.5 - capW, -thick * 0.58, capW, thick * 1.16);

  ctx.restore();
}

/**
 * Tunnel mirror / beam splitter ('/' or '\'): cobalt-tinted semi-transparent
 * prism slab with double edge sheen.
 */
function drawTunnelMirror(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  orientation: 'slash' | 'backslash',
): void {
  const angle = orientation === 'slash' ? -Math.PI * 0.25 : Math.PI * 0.25;
  const len = s * 0.74;
  const thick = Math.max(7, s * 0.165);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Translucent cobalt optical prism slab
  const grad = ctx.createLinearGradient(0, -thick * 0.5, 0, thick * 0.5);
  grad.addColorStop(0, 'rgba(27, 73, 196, 0.34)');
  grad.addColorStop(0.5, 'rgba(200, 218, 255, 0.42)');
  grad.addColorStop(1, 'rgba(27, 73, 196, 0.34)');

  drawRoundedRectPath(ctx, -len * 0.5, -thick * 0.5, len, thick, 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Crisp cobalt prism border
  ctx.strokeStyle = PALETTE.accent;
  ctx.lineWidth = Math.max(1.3, s * 0.026);
  ctx.stroke();

  // Double edge sheen (two parallel fine refractive highlight lines)
  const edgeOffset = thick * 0.24;
  ctx.strokeStyle = 'rgba(252, 251, 248, 0.9)';
  ctx.lineWidth = Math.max(1, s * 0.02);
  ctx.beginPath();
  ctx.moveTo(-len * 0.42, -edgeOffset);
  ctx.lineTo(len * 0.42, -edgeOffset);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(27, 73, 196, 0.65)';
  ctx.lineWidth = Math.max(0.9, s * 0.018);
  ctx.beginPath();
  ctx.moveTo(-len * 0.38, edgeOffset);
  ctx.lineTo(len * 0.38, edgeOffset);
  ctx.stroke();

  // Diagonal internal prism sparkle hatch
  ctx.strokeStyle = 'rgba(252, 251, 248, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-len * 0.12, -thick * 0.45);
  ctx.lineTo(-len * 0.04, thick * 0.45);
  ctx.moveTo(len * 0.08, -thick * 0.45);
  ctx.lineTo(len * 0.16, thick * 0.45);
  ctx.stroke();

  // Minimal precision cobalt end mounting pins
  const pinR = Math.max(1.8, s * 0.038);
  ctx.fillStyle = PALETTE.accentHover;
  ctx.beginPath();
  ctx.arc(-len * 0.5, 0, pinR, 0, Math.PI * 2);
  ctx.arc(len * 0.5, 0, pinR, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Resonance plate ('res_v' vertical / 'res_h' horizontal):
 * dual-bar copper-cobalt resonator.
 */
function drawResonancePlate(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  orientation: 'v' | 'h',
): void {
  const barLen = s * 0.68;
  const barThick = Math.max(3.4, s * 0.072);
  const gap = Math.max(3.8, s * 0.085);

  ctx.save();
  ctx.translate(cx, cy);
  if (orientation === 'h') {
    ctx.rotate(Math.PI * 0.5);
  }

  // Insulator bridges connecting the twin copper-cobalt resonator rails
  const bridgeW = gap + barThick * 1.4;
  const bridgeH = Math.max(2.6, s * 0.055);
  ctx.fillStyle = PALETTE.solidWall;
  ctx.fillRect(-bridgeW * 0.5, -barLen * 0.36 - bridgeH * 0.5, bridgeW, bridgeH);
  ctx.fillRect(-bridgeW * 0.5, barLen * 0.36 - bridgeH * 0.5, bridgeW, bridgeH);

  // Subtle cobalt resonance shimmer inside the narrow gap between rails
  ctx.fillStyle = 'rgba(27, 73, 196, 0.14)';
  ctx.fillRect(-gap * 0.5, -barLen * 0.42, gap, barLen * 0.84);

  // Left vertical bar: Copper resonator rail (#C8432B)
  const leftX = -gap * 0.5 - barThick;
  drawRoundedRectPath(ctx, leftX, -barLen * 0.5, barThick, barLen, 1.8);
  ctx.fillStyle = PALETTE.copper;
  ctx.fill();
  // Specular vertical highlight
  ctx.fillStyle = 'rgba(252, 251, 248, 0.35)';
  ctx.fillRect(leftX + barThick * 0.2, -barLen * 0.44, Math.max(1, barThick * 0.26), barLen * 0.88);

  // Right vertical bar: Cobalt resonator rail (#1B49C4)
  const rightX = gap * 0.5;
  drawRoundedRectPath(ctx, rightX, -barLen * 0.5, barThick, barLen, 1.8);
  ctx.fillStyle = PALETTE.accent;
  ctx.fill();
  ctx.fillStyle = 'rgba(252, 251, 248, 0.35)';
  ctx.fillRect(rightX + barThick * 0.2, -barLen * 0.44, Math.max(1, barThick * 0.26), barLen * 0.88);

  // Center harmonic tuning dot
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1.8, s * 0.036), 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.board;
  ctx.fill();
  ctx.strokeStyle = PALETTE.solidWall;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.restore();
}

/**
 * Phase shifter: cobalt optical crystal slab with crisp π engraving.
 */
function drawPhaseShifter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
): void {
  const half = s * 0.3;
  const chamfer = s * 0.09;

  ctx.save();
  ctx.translate(cx, cy);

  // Octagonal chamfered crystal slab silhouette
  ctx.beginPath();
  ctx.moveTo(-half + chamfer, -half);
  ctx.lineTo(half - chamfer, -half);
  ctx.lineTo(half, -half + chamfer);
  ctx.lineTo(half, half - chamfer);
  ctx.lineTo(half - chamfer, half);
  ctx.lineTo(-half + chamfer, half);
  ctx.lineTo(-half, half - chamfer);
  ctx.lineTo(-half, -half + chamfer);
  ctx.closePath();

  const crystalGrad = ctx.createLinearGradient(-half, -half, half, half);
  crystalGrad.addColorStop(0, 'rgba(27, 73, 196, 0.22)');
  crystalGrad.addColorStop(0.45, 'rgba(226, 236, 255, 0.65)');
  crystalGrad.addColorStop(1, 'rgba(27, 73, 196, 0.24)');
  ctx.fillStyle = crystalGrad;
  ctx.fill();

  ctx.strokeStyle = PALETTE.accent;
  ctx.lineWidth = Math.max(1.6, s * 0.032);
  ctx.stroke();

  // Inner chamfered facet hairline
  const inner = half * 0.78;
  const iCh = chamfer * 0.78;
  ctx.beginPath();
  ctx.moveTo(-inner + iCh, -inner);
  ctx.lineTo(inner - iCh, -inner);
  ctx.lineTo(inner, -inner + iCh);
  ctx.lineTo(inner, inner - iCh);
  ctx.lineTo(inner - iCh, inner);
  ctx.lineTo(-inner + iCh, inner);
  ctx.lineTo(-inner, inner - iCh);
  ctx.lineTo(-inner, -inner + iCh);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(27, 73, 196, 0.3)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Crisp π engraving at center
  const fontSize = Math.max(12, Math.min(24, Math.round(s * 0.36)));
  ctx.fillStyle = PALETTE.accentHover;
  ctx.font = `700 ${fontSize}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('π', 0, 1);

  ctx.restore();
}

/**
 * Quantum observer: copper electromagnetic coil ring + sensor LED that glows
 * #C8432B when triggered.
 */
function drawObserver(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  triggered: boolean,
  pulse: number,
  nowMs: number,
  reducedMotion: boolean,
): void {
  const outerR = s * 0.31;
  const innerR = s * 0.19;
  const coilMidR = (outerR + innerR) * 0.5;
  const coilThick = outerR - innerR;

  ctx.save();
  ctx.translate(cx, cy);

  // Active copper electromagnetic field wash when triggered
  if (triggered) {
    const hum = reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(nowMs * 0.01);
    const fieldR = outerR * (1.28 + pulse * 0.18);
    const aura = ctx.createRadialGradient(0, 0, innerR * 0.6, 0, 0, fieldR);
    aura.addColorStop(0, `rgba(200, 67, 43, ${(0.22 * hum).toFixed(3)})`);
    aura.addColorStop(1, 'rgba(200, 67, 43, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, fieldR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dark graphite mounting chassis behind coil
  ctx.beginPath();
  ctx.arc(0, 0, outerR + 1.2, 0, Math.PI * 2);
  ctx.strokeStyle = PALETTE.solidWall;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Copper electromagnetic coil torus (#C8432B)
  ctx.beginPath();
  ctx.arc(0, 0, coilMidR, 0, Math.PI * 2);
  ctx.strokeStyle = PALETTE.copper;
  ctx.lineWidth = coilThick;
  ctx.stroke();

  // Radial copper wire-winding striations around the torus
  const windings = 16;
  ctx.strokeStyle = 'rgba(252, 251, 248, 0.38)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < windings; i++) {
    const a = (i * Math.PI * 2) / windings;
    ctx.moveTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
    ctx.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
  }
  ctx.stroke();

  // Inner aperture ring
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.strokeStyle = PALETTE.solidWall;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Subtle central sensor reticle inside clear optical bore
  const ret = innerR * 0.55;
  ctx.strokeStyle = triggered
    ? 'rgba(200, 67, 43, 0.65)'
    : 'rgba(85, 89, 102, 0.4)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-ret, 0);
  ctx.lineTo(ret, 0);
  ctx.moveTo(0, -ret);
  ctx.lineTo(0, ret);
  ctx.stroke();

  // Sensor LED pod mounted at top-right of the coil housing
  const ledX = outerR * 0.78;
  const ledY = -outerR * 0.78;
  const ledR = Math.max(2.6, s * 0.064);

  if (triggered) {
    const ledGlow = ctx.createRadialGradient(ledX, ledY, 0, ledX, ledY, ledR * 3.1);
    ledGlow.addColorStop(0, 'rgba(200, 67, 43, 0.92)');
    ledGlow.addColorStop(0.45, 'rgba(200, 67, 43, 0.35)');
    ledGlow.addColorStop(1, 'rgba(200, 67, 43, 0)');
    ctx.fillStyle = ledGlow;
    ctx.beginPath();
    ctx.arc(ledX, ledY, ledR * 3.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // LED bezel
  ctx.beginPath();
  ctx.arc(ledX, ledY, ledR + 1.1, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.solidWall;
  ctx.fill();

  // LED core
  ctx.beginPath();
  ctx.arc(ledX, ledY, ledR, 0, Math.PI * 2);
  ctx.fillStyle = triggered ? PALETTE.copper : '#5B5E68';
  ctx.fill();

  // Specular LED dot
  ctx.beginPath();
  ctx.arc(ledX - ledR * 0.28, ledY - ledR * 0.28, ledR * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = triggered ? '#FFD6CE' : 'rgba(252, 251, 248, 0.45)';
  ctx.fill();

  ctx.restore();
}
