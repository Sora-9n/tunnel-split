import {
  DEFAULT_DARK_MAX_INTENSITY,
  DEFAULT_INTENSITY_GATE_THRESHOLD,
  FLOAT_EPS,
  type Coord,
  type Dir,
  type EnergyLevel,
  type PieceKind,
} from '../engine';
import { PALETTE } from '../styles/palette';
import { DECOHERENT_COLOR } from './phaseColor';

const FONT_STACK =
  "ui-monospace, 'SFMono-Regular', 'Inter', 'Noto Sans JP', monospace";

export interface PieceDrawOptions {
  readonly fixed?: boolean;
  readonly alpha?: number;
  readonly tint?: 'none' | 'valid' | 'invalid';
  readonly observerTriggered?: boolean;
  readonly observerPulse?: number;
  readonly energyTriggered?: boolean;
  readonly energyPulse?: number;
  readonly energyTo?: EnergyLevel;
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
  readonly openProgress: number;
  readonly blockFlash: number;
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
 * Dark anodized titanium mounting plate for fixed optical hardware.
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
  const radius = Math.max(3, cellSize * 0.07);

  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = PALETTE.fixedPiecePlate;
  ctx.fill();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 4 precision micro-bolts in corners
  const rivetOffset = Math.max(4, cellSize * 0.115);
  const rivetR = Math.max(1.1, Math.min(1.9, cellSize * 0.028));
  const corners: readonly [number, number][] = [
    [x + rivetOffset, y + rivetOffset],
    [x + w - rivetOffset, y + rivetOffset],
    [x + rivetOffset, y + h - rivetOffset],
    [x + w - rivetOffset, y + h - rivetOffset],
  ];

  ctx.fillStyle = 'rgba(148, 163, 184, 0.48)';
  for (const [rx, ry] of corners) {
    ctx.beginPath();
    ctx.arc(rx, ry, rivetR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Neon cyan corner reticles for the selected cell.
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
  const pulse = reducedMotion ? 1 : 0.72 + 0.28 * Math.sin(nowMs * 0.006);

  ctx.save();
  ctx.shadowColor = PALETTE.accent;
  ctx.shadowBlur = 8;
  ctx.strokeStyle = PALETTE.accent;
  ctx.globalAlpha = pulse;
  ctx.lineWidth = Math.max(1.6, cellSize * 0.032);
  ctx.lineCap = 'square';

  ctx.beginPath();
  ctx.moveTo(cx - half, cy - half + arm);
  ctx.lineTo(cx - half, cy - half);
  ctx.lineTo(cx - half + arm, cy - half);

  ctx.moveTo(cx + half - arm, cy - half);
  ctx.lineTo(cx + half, cy - half);
  ctx.lineTo(cx + half, cy - half + arm);

  ctx.moveTo(cx + half, cy + half - arm);
  ctx.lineTo(cx + half, cy + half);
  ctx.lineTo(cx + half - arm, cy + half);

  ctx.moveTo(cx - half + arm, cy + half);
  ctx.lineTo(cx - half, cy + half);
  ctx.lineTo(cx - half, cy + half - arm);
  ctx.stroke();

  ctx.restore();
}

/**
 * Placement validity highlight on hover or drag target.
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
    ctx.fillStyle = 'rgba(34, 211, 238, 0.08)';
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.65)';
    ctx.setLineDash([4, 3]);
  } else {
    ctx.fillStyle = 'rgba(244, 63, 94, 0.12)';
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.78)';
    ctx.setLineDash([3, 3]);
  }
  ctx.lineWidth = 1.4;
  drawRoundedRectPath(ctx, x, y, size, size, 4);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Luminous resonance coupling guide spanning L ∈ {1, 2, 3} cavity cells.
 * E1 cavities glow cyan-amber; E2 cavities glow violet-cyan with a subtle `E2` badge.
 */
export function drawResonanceGuide(
  ctx: CanvasRenderingContext2D,
  frontBarrierCenter: Coord,
  cavityCenters: readonly Coord[],
  backBarrierCenter: Coord,
  orientation: 'h' | 'v',
  cellSize: number,
  isPreview: boolean,
  nowMs: number,
  reducedMotion: boolean,
  energy: EnergyLevel = 1,
): void {
  if (cavityCenters.length === 0) {
    return;
  }

  const firstCav = cavityCenters[0]!;
  const lastCav = cavityCenters[cavityCenters.length - 1]!;
  const half = cellSize * 0.44;
  const dashOffset = reducedMotion ? 0 : -(nowMs * 0.02);

  const minX = Math.min(firstCav.x, lastCav.x) - half;
  const minY = Math.min(firstCav.y, lastCav.y) - half;
  const maxX = Math.max(firstCav.x, lastCav.x) + half;
  const maxY = Math.max(firstCav.y, lastCav.y) + half;
  const boxW = maxX - minX;
  const boxH = maxY - minY;

  const isE2 = energy === 2;
  const fillRgba = isE2
    ? isPreview
      ? 'rgba(167, 139, 250, 0.13)'
      : 'rgba(167, 139, 250, 0.06)'
    : isPreview
      ? 'rgba(34, 211, 238, 0.11)'
      : 'rgba(34, 211, 238, 0.05)';
  const frameRgba = isE2
    ? isPreview
      ? 'rgba(167, 139, 250, 0.82)'
      : 'rgba(167, 139, 250, 0.46)'
    : isPreview
      ? 'rgba(245, 158, 11, 0.78)'
      : 'rgba(245, 158, 11, 0.42)';
  const railRgba = isE2
    ? isPreview
      ? 'rgba(196, 181, 253, 0.85)'
      : 'rgba(167, 139, 250, 0.48)'
    : isPreview
      ? 'rgba(34, 211, 238, 0.8)'
      : 'rgba(34, 211, 238, 0.46)';

  ctx.save();

  // Unified dashed cavity frame across all L cells
  drawRoundedRectPath(ctx, minX, minY, boxW, boxH, 4);
  ctx.fillStyle = fillRgba;
  ctx.fill();

  ctx.strokeStyle = frameRgba;
  ctx.lineWidth = isPreview ? 1.55 : 1.1;
  ctx.setLineDash([4, 3]);
  ctx.lineDashOffset = dashOffset;
  ctx.stroke();

  // Twin harmonic coupling rails from front barrier to back barrier
  const dirX = Math.sign(backBarrierCenter.x - frontBarrierCenter.x);
  const dirY = Math.sign(backBarrierCenter.y - frontBarrierCenter.y);
  const startX = frontBarrierCenter.x + dirX * cellSize * 0.28;
  const startY = frontBarrierCenter.y + dirY * cellSize * 0.28;
  const endX = backBarrierCenter.x - dirX * cellSize * 0.42;
  const endY = backBarrierCenter.y - dirY * cellSize * 0.42;

  const perpX = orientation === 'h' ? 0 : 1;
  const perpY = orientation === 'h' ? 1 : 0;
  const railSpread = cellSize * 0.22;

  ctx.strokeStyle = railRgba;
  ctx.lineWidth = isPreview ? 1.45 : 1.05;
  ctx.setLineDash(isE2 ? [3.5, 2.5] : [5, 4]);
  ctx.lineDashOffset = -dashOffset;

  ctx.beginPath();
  ctx.moveTo(startX + perpX * railSpread, startY + perpY * railSpread);
  ctx.lineTo(endX + perpX * railSpread, endY + perpY * railSpread);
  ctx.moveTo(startX - perpX * railSpread, startY - perpY * railSpread);
  ctx.lineTo(endX - perpX * railSpread, endY - perpY * railSpread);
  ctx.stroke();

  // Harmonic antinode dots in each cavity cell
  ctx.setLineDash([]);
  const nodeR = Math.max(2, cellSize * 0.04);
  ctx.fillStyle = railRgba;
  for (const cav of cavityCenters) {
    ctx.beginPath();
    ctx.arc(cav.x, cav.y, nodeR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle pill badge when cavity is E2-resonant (or multi-cell preview)
  if (isE2 || (isPreview && cavityCenters.length > 1)) {
    const midX = (minX + maxX) * 0.5;
    const midY = minY + Math.max(7, cellSize * 0.14);
    const label = isE2 ? `E2·L${cavityCenters.length}` : `L${cavityCenters.length}`;
    const fontSize = Math.max(7, Math.min(9.5, Math.round(cellSize * 0.145)));
    ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
    const tw = ctx.measureText(label).width;
    const pw = tw + 7;
    const ph = fontSize + 3.5;

    drawRoundedRectPath(ctx, midX - pw * 0.5, midY - ph * 0.5, pw, ph, ph * 0.5);
    ctx.fillStyle = 'rgba(9, 13, 20, 0.88)';
    ctx.fill();
    ctx.strokeStyle = isE2 ? PALETTE.violet : PALETTE.accent;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = isE2 ? '#E9D5FF' : '#CFFAFE';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, midX, midY + 0.5);
  }

  ctx.restore();
}

/**
 * Dark titanium & neon cyan laser emitter collimator pointing in `dir`.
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

  // Active neon cyan emission bloom at nozzle tip
  const pulse = reducedMotion ? 1 : 0.82 + 0.18 * Math.sin(nowMs * 0.008);
  const glowR = active ? s * 0.34 : s * 0.2;
  const glow = ctx.createRadialGradient(s * 0.34, 0, s * 0.02, s * 0.34, 0, glowR);
  glow.addColorStop(
    0,
    `rgba(34, 211, 238, ${((active ? 0.65 : 0.24) * pulse).toFixed(3)})`,
  );
  glow.addColorStop(1, 'rgba(34, 211, 238, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(s * 0.34, 0, glowR, 0, Math.PI * 2);
  ctx.fill();

  // Rear dark titanium housing
  const bodyW = s * 0.42;
  const bodyH = s * 0.44;
  drawRoundedRectPath(ctx, -s * 0.33, -bodyH * 0.5, bodyW, bodyH, s * 0.08);
  ctx.fillStyle = '#1E293B';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Machined collimator barrel
  ctx.beginPath();
  ctx.moveTo(s * 0.05, -s * 0.17);
  ctx.lineTo(s * 0.35, -s * 0.1);
  ctx.lineTo(s * 0.35, s * 0.1);
  ctx.lineTo(s * 0.05, s * 0.17);
  ctx.closePath();
  const barrelGrad = ctx.createLinearGradient(0, -s * 0.17, 0, s * 0.17);
  barrelGrad.addColorStop(0, '#475569');
  barrelGrad.addColorStop(0.5, '#334155');
  barrelGrad.addColorStop(1, '#1E293B');
  ctx.fillStyle = barrelGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Glowing cyan retention collar
  ctx.fillStyle = PALETTE.accent;
  ctx.fillRect(s * 0.03, -s * 0.2, s * 0.045, s * 0.4);

  // Luminous neon cyan phase-0 core lens
  ctx.shadowColor = PALETTE.accent;
  ctx.shadowBlur = active ? 10 : 5;
  ctx.beginPath();
  ctx.arc(-s * 0.11, 0, s * 0.105, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.accent;
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.beginPath();
  ctx.arc(-s * 0.11, 0, s * 0.05, 0, Math.PI * 2);
  ctx.fillStyle = '#ECFEFF';
  ctx.fill();

  // Bright nozzle aperture
  ctx.fillStyle = active ? '#ECFEFF' : PALETTE.accent;
  ctx.fillRect(s * 0.33, -s * 0.08, s * 0.045, s * 0.16);

  ctx.restore();
}

/**
 * Precision dark photodiode detector with neon progress arc (cyan -> emerald lock).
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
  const outerR = s * 0.35;
  const ringR = s * 0.285;
  const innerR = s * 0.205;
  const ringWidth = Math.max(2.6, s * 0.065);

  const ratio =
    targetIntensity > FLOAT_EPS
      ? clamp(visual.currentIntensity / targetIntensity, 0, 1)
      : visual.satisfied
        ? 1
        : 0;

  const isLocked = visual.satisfied && visual.playbackState !== 'idle';

  ctx.save();

  if (isLocked) {
    const pulse = reducedMotion ? 1 : 0.88 + 0.12 * Math.sin(nowMs * 0.006);
    const halo = ctx.createRadialGradient(cx, cy, innerR * 0.3, cx, cy, outerR * 1.45);
    halo.addColorStop(0, `rgba(52, 211, 153, ${(0.34 * pulse).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(52, 211, 153, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 1.45, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer machined bezel
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fillStyle = '#0A0F1A';
  ctx.fill();
  ctx.strokeStyle = isLocked ? PALETTE.emerald : 'rgba(148, 163, 184, 0.32)';
  ctx.lineWidth = isLocked ? 1.6 : 1.2;
  ctx.stroke();

  // Progress track
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.15)';
  ctx.lineWidth = ringWidth;
  ctx.stroke();

  // Real-time luminous intensity progress arc
  if (visual.playbackState !== 'idle' && ratio > 0.001) {
    const startAngle = -Math.PI * 0.5;
    const endAngle = startAngle + Math.PI * 2 * ratio;
    const arcColor = visual.satisfied ? PALETTE.emerald : PALETTE.accent;
    ctx.save();
    ctx.shadowColor = arcColor;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, startAngle, endAngle);
    ctx.strokeStyle = arcColor;
    ctx.lineWidth = ringWidth;
    ctx.lineCap = ratio >= 0.999 ? 'butt' : 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Inner optical sensor core
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fillStyle = isLocked ? 'rgba(52, 211, 153, 0.14)' : '#0D1422';
  ctx.fill();
  ctx.strokeStyle = isLocked
    ? 'rgba(52, 211, 153, 0.5)'
    : 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Cardinal reticle ticks
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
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
  const fontSize = Math.max(8, Math.min(12.5, Math.round(s * (targetPct >= 100 ? 0.17 : 0.19))));
  ctx.fillStyle = isLocked ? PALETTE.emerald : PALETTE.ink;
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + 0.5);

  ctx.restore();
}

/**
 * Dark-port null sensor (0% target): locks emerald when quiet, flares neon magenta/coral on leakage.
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
  const outerR = s * 0.345;
  const innerR = s * 0.215;
  const ringWidth = Math.max(2.8, s * 0.074);
  const isAlert = visual.playbackState !== 'idle' && visual.alert;
  const isSatisfied = visual.playbackState !== 'idle' && !visual.alert && visual.satisfied;

  ctx.save();

  if (isAlert) {
    const pulse = reducedMotion ? 1 : 0.72 + 0.28 * Math.sin(nowMs * 0.012);
    const halo = ctx.createRadialGradient(cx, cy, innerR * 0.3, cx, cy, outerR * 1.45);
    halo.addColorStop(0, `rgba(244, 63, 94, ${(0.38 * pulse).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 1.45, 0, Math.PI * 2);
    ctx.fill();
  } else if (isSatisfied) {
    const halo = ctx.createRadialGradient(cx, cy, innerR * 0.3, cx, cy, outerR * 1.3);
    halo.addColorStop(0, 'rgba(52, 211, 153, 0.22)');
    halo.addColorStop(1, 'rgba(52, 211, 153, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.beginPath();
  ctx.arc(cx, cy, outerR - ringWidth * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = '#070A12';
  ctx.fill();
  ctx.strokeStyle = isAlert
    ? PALETTE.magenta
    : isSatisfied
      ? PALETTE.emerald
      : '#2A364F';
  ctx.lineWidth = ringWidth;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fillStyle = isAlert ? 'rgba(244, 63, 94, 0.16)' : '#090D16';
  ctx.fill();
  ctx.strokeStyle = isAlert
    ? 'rgba(244, 63, 94, 0.7)'
    : isSatisfied
      ? 'rgba(52, 211, 153, 0.6)'
      : 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Null cross-line
  const slashR = innerR * 0.8;
  ctx.strokeStyle = isAlert
    ? 'rgba(244, 63, 94, 0.45)'
    : isSatisfied
      ? 'rgba(52, 211, 153, 0.35)'
      : 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - slashR, cy - slashR);
  ctx.lineTo(cx + slashR, cy + slashR);
  ctx.stroke();

  const maxVal = maxIntensity ?? DEFAULT_DARK_MAX_INTENSITY;
  const label = maxVal <= 0.05 + FLOAT_EPS ? '0%' : `≤${Math.round(maxVal * 100)}%`;
  const fontSize = Math.max(8, Math.min(12, Math.round(s * 0.185)));
  ctx.fillStyle = isAlert
    ? '#FDA4AF'
    : isSatisfied
      ? PALETTE.emerald
      : PALETTE.muted;
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + 0.5);

  ctx.restore();
}

/**
 * Precision dark shutter intensity gate: emerald open channel, magenta block flash, dark glass threshold pill.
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

  const verticalBeamOnly =
    allowedDirs !== undefined &&
    allowedDirs.length > 0 &&
    allowedDirs.every((d) => d === 'N' || d === 'S');

  ctx.save();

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

  const frameColor = gateState.opened
    ? PALETTE.emerald
    : flash > 0.05
      ? PALETTE.magenta
      : PALETTE.accent;

  ctx.shadowColor = frameColor;
  ctx.shadowBlur = gateState.opened || flash > 0.05 ? 8 : 3;
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = Math.max(1.4, s * 0.03);
  ctx.strokeRect(-housingW * 0.5, -housingH * 0.5, housingW, housingH);
  ctx.shadowBlur = 0;

  const jawColor = gateState.opened
    ? 'rgba(52, 211, 153, 0.32)'
    : flash > 0.05
      ? 'rgba(244, 63, 94, 0.42)'
      : '#1E293B';
  const jawTrim = gateState.opened
    ? PALETTE.emerald
    : flash > 0.05
      ? PALETTE.magenta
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

  ctx.fillStyle = jawTrim;
  const lipH = Math.max(1.6, s * 0.034);
  ctx.fillRect(-jawW * 0.5, topJawBottom - lipH, jawW, lipH);
  ctx.fillRect(-jawW * 0.5, botJawTop, jawW, lipH);

  if (flash > 0.02 && !gateState.opened) {
    const pulse = reducedMotion ? 1 : 0.75 + 0.25 * Math.sin(nowMs * 0.03);
    ctx.strokeStyle = `rgba(244, 63, 94, ${(flash * pulse).toFixed(3)})`;
    ctx.lineWidth = Math.max(2.5, s * 0.06);
    ctx.beginPath();
    ctx.moveTo(0, -housingH * 0.44);
    ctx.lineTo(0, housingH * 0.44);
    ctx.stroke();
  }

  if (gateState.opened && openT > 0.2) {
    ctx.fillStyle = `rgba(52, 211, 153, ${(0.2 * openT).toFixed(3)})`;
    ctx.fillRect(-housingW * 0.42, -currentGap * 0.5, housingW * 0.84, currentGap);
  }

  ctx.restore();

  // Dark glass threshold badge pill
  const badgeText = `≥${Math.round(thresh * 100)}%`;
  const fontSize = Math.max(7.5, Math.min(10.5, Math.round(s * 0.155)));
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  const textMetrics = ctx.measureText(badgeText);
  const pillW = Math.min(s * 0.86, textMetrics.width + Math.max(7, s * 0.14));
  const pillH = fontSize + Math.max(4, s * 0.075);
  const pillX = cx - pillW * 0.5;
  const pillY = cy + s * 0.25 - pillH * 0.5;

  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH * 0.5);
  ctx.fillStyle = 'rgba(9, 13, 20, 0.92)';
  ctx.fill();
  ctx.strokeStyle = gateState.opened
    ? PALETTE.emerald
    : flash > 0.05
      ? PALETTE.magenta
      : 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = gateState.opened
    ? PALETTE.emerald
    : flash > 0.05
      ? PALETTE.magenta
      : PALETTE.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, cx, pillY + pillH * 0.5 + 0.5);

  ctx.restore();
}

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
    energyTriggered = false,
    energyPulse = 0,
    energyTo = 2,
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
      drawHalfMirror(ctx, cx, cy, cellSize, 'slash');
      break;
    case 'splitter_backslash':
      drawHalfMirror(ctx, cx, cy, cellSize, 'backslash');
      break;
    case 'barrier_plate_v':
      drawBarrierPlate(ctx, cx, cy, cellSize, 'v');
      break;
    case 'barrier_plate_h':
      drawBarrierPlate(ctx, cx, cy, cellSize, 'h');
      break;
    case 'phase_pi':
      drawPhaseShifter(ctx, cx, cy, cellSize, 'pi');
      break;
    case 'phase_half_pi':
      drawPhaseShifter(ctx, cx, cy, cellSize, 'half_pi');
      break;
    case 'energy_shifter':
      drawEnergyShifter(ctx, cx, cy, cellSize, energyTriggered, energyPulse, energyTo);
      break;
    case 'observer':
      drawObserver(ctx, cx, cy, cellSize, observerTriggered, observerPulse, nowMs, reducedMotion);
      break;
  }

  if (tint === 'invalid') {
    const r = cellSize * 0.16;
    ctx.strokeStyle = PALETTE.magenta;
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
 * Normal mirror ('/' or '\'):
 * Heavy opaque anodized-titanium light-blocking backing (with schematic matte hatch)
 * laminated to a high-reflectance silver-chrome optical face (100% reflection, zero transmission).
 */
function drawNormalMirror(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  orientation: 'slash' | 'backslash',
): void {
  const angle = orientation === 'slash' ? -Math.PI * 0.25 : Math.PI * 0.25;
  const len = s * 0.74;
  const totalThick = Math.max(8, s * 0.175);
  const faceThick = Math.max(3, totalThick * 0.38);
  const backThick = totalThick - faceThick;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // 1. Opaque light-blocking dark titanium backing slab (lower half)
  drawRoundedRectPath(ctx, -len * 0.5, -totalThick * 0.5, len, totalThick, 2.2);
  ctx.fillStyle = '#141D2E';
  ctx.fill();

  // Subtle solid machined backing bevel
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(-len * 0.46, -totalThick * 0.5 + faceThick, len * 0.92, backThick - 1);

  // Optical-schematic diagonal light-blocking hatch ticks along titanium backing
  ctx.save();
  ctx.beginPath();
  ctx.rect(-len * 0.44, -totalThick * 0.5 + faceThick, len * 0.88, backThick);
  ctx.clip();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
  ctx.lineWidth = Math.max(0.9, s * 0.017);
  const hatchStep = Math.max(4.5, s * 0.095);
  ctx.beginPath();
  for (let hx = -len * 0.5; hx <= len * 0.5 + backThick; hx += hatchStep) {
    ctx.moveTo(hx, -totalThick * 0.5 + faceThick);
    ctx.lineTo(hx - backThick * 0.9, totalThick * 0.5 + 1);
  }
  ctx.stroke();
  ctx.restore();

  // Outer dark titanium perimeter stroke
  drawRoundedRectPath(ctx, -len * 0.5, -totalThick * 0.5, len, totalThick, 2.2);
  ctx.strokeStyle = '#64748B';
  ctx.lineWidth = Math.max(1.1, s * 0.022);
  ctx.stroke();

  // 2. Gleaming 100%-reflectance polished silver optical face (upper half)
  const faceY = -totalThick * 0.5;
  const silverGrad = ctx.createLinearGradient(0, faceY, 0, faceY + faceThick);
  silverGrad.addColorStop(0, '#FFFFFF');
  silverGrad.addColorStop(0.55, PALETTE.mirrorHighlight);
  silverGrad.addColorStop(1, '#94A3B8');
  ctx.fillStyle = silverGrad;
  ctx.fillRect(-len * 0.46, faceY + 0.5, len * 0.92, faceThick);

  // Sharp white specular edge line
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(-len * 0.42, faceY + 0.6, len * 0.84, Math.max(1, faceThick * 0.34));

  // 3. Solid heavy machined titanium end-clamps (clearly opaque vs half-mirror open pins)
  const capW = Math.max(3.6, s * 0.078);
  const capH = totalThick * 1.18;
  ctx.fillStyle = '#475569';
  ctx.fillRect(-len * 0.5 - 0.5, -capH * 0.5, capW, capH);
  ctx.fillRect(len * 0.5 - capW + 0.5, -capH * 0.5, capW, capH);
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(-len * 0.5 - 0.5, -capH * 0.5, capW, Math.max(1.2, capH * 0.22));
  ctx.fillRect(len * 0.5 - capW + 0.5, -capH * 0.5, capW, Math.max(1.2, capH * 0.22));

  ctx.restore();
}

/**
 * Half mirror / 50:50 beam splitter ('/' or '\'):
 * Translucent neon-cyan optical glass/prism plate with a crisp dashed internal slit,
 * immediately signaling 50% transmission + 50% reflection.
 */
function drawHalfMirror(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  orientation: 'slash' | 'backslash',
): void {
  const angle = orientation === 'slash' ? -Math.PI * 0.25 : Math.PI * 0.25;
  const len = s * 0.76;
  const thick = Math.max(7.2, s * 0.165);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Translucent cyan optical glass prism slab
  const grad = ctx.createLinearGradient(0, -thick * 0.5, 0, thick * 0.5);
  grad.addColorStop(0, 'rgba(34, 211, 238, 0.22)');
  grad.addColorStop(0.5, 'rgba(207, 250, 254, 0.1)');
  grad.addColorStop(1, 'rgba(34, 211, 238, 0.22)');

  ctx.shadowColor = 'rgba(34, 211, 238, 0.55)';
  ctx.shadowBlur = 7;
  drawRoundedRectPath(ctx, -len * 0.5, -thick * 0.5, len, thick, 2.2);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = PALETTE.accent;
  ctx.lineWidth = Math.max(1.2, s * 0.024);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Crisp dashed 50:50 beam-splitter dielectric slit along centerline
  const dashOn = Math.max(4, len * 0.125);
  const dashOff = Math.max(3, len * 0.095);
  ctx.strokeStyle = '#ECFEFF';
  ctx.lineWidth = Math.max(1.6, s * 0.032);
  ctx.lineCap = 'butt';
  ctx.setLineDash([dashOn, dashOff]);
  ctx.beginPath();
  ctx.moveTo(-len * 0.42, 0);
  ctx.lineTo(len * 0.42, 0);
  ctx.stroke();
  ctx.setLineDash([]);

  // Delicate outer prism edge refractions
  const edgeOffset = thick * 0.34;
  ctx.strokeStyle = 'rgba(165, 243, 252, 0.48)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(-len * 0.4, -edgeOffset);
  ctx.lineTo(len * 0.4, -edgeOffset);
  ctx.moveTo(-len * 0.4, edgeOffset);
  ctx.lineTo(len * 0.4, edgeOffset);
  ctx.stroke();

  // Hollow precision ring mount pins (contrasting solid end-clamps of normal mirror)
  const pinR = Math.max(2.1, s * 0.042);
  for (const px of [-len * 0.5, len * 0.5]) {
    ctx.beginPath();
    ctx.arc(px, 0, pinR, 0, Math.PI * 2);
    ctx.fillStyle = '#0D121D';
    ctx.fill();
    ctx.strokeStyle = '#67E8F9';
    ctx.lineWidth = Math.max(1.1, s * 0.022);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Placeable Barrier Plate ('barrier_plate_v' / 'barrier_plate_h'):
 * Sleek optical potential-barrier frame matching standard V1 barrier physics
 * (twin cyan/amber resonant crystal fins inside dark titanium clamp mounts).
 */
function drawBarrierPlate(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  orientation: 'v' | 'h',
): void {
  const barLen = s * 0.72;
  const barThick = Math.max(3.2, s * 0.068);
  const gap = Math.max(4.0, s * 0.09);

  ctx.save();
  ctx.translate(cx, cy);
  if (orientation === 'h') {
    ctx.rotate(Math.PI * 0.5);
  }

  // Translucent potential field sheet between the twin fins
  const fieldW = gap + barThick * 2;
  ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
  ctx.fillRect(-fieldW * 0.5, -barLen * 0.46, fieldW, barLen * 0.92);

  // Subtle dashed center potential membrane
  ctx.strokeStyle = 'rgba(165, 243, 252, 0.52)';
  ctx.lineWidth = 1;
  ctx.setLineDash([2.5, 2.5]);
  ctx.beginPath();
  ctx.moveTo(0, -barLen * 0.42);
  ctx.lineTo(0, barLen * 0.42);
  ctx.stroke();
  ctx.setLineDash([]);

  // Machined anodized optical top & bottom clamp caps
  const clampW = fieldW + Math.max(3.6, s * 0.075);
  const clampH = Math.max(3.8, s * 0.075);
  for (const cyPos of [-barLen * 0.5, barLen * 0.5 - clampH]) {
    drawRoundedRectPath(ctx, -clampW * 0.5, cyPos, clampW, clampH, 1.5);
    ctx.fillStyle = '#253147';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  // Left potential fin: Amber-gold resonance coupler
  const finLen = barLen - clampH * 1.5;
  const leftX = -gap * 0.5 - barThick;
  ctx.shadowColor = 'rgba(245, 158, 11, 0.55)';
  ctx.shadowBlur = 5;
  drawRoundedRectPath(ctx, leftX, -finLen * 0.5, barThick, finLen, 1.4);
  ctx.fillStyle = PALETTE.copper;
  ctx.fill();

  // Right potential fin: Neon-cyan barrier face
  const rightX = gap * 0.5;
  ctx.shadowColor = 'rgba(34, 211, 238, 0.6)';
  ctx.shadowBlur = 6;
  drawRoundedRectPath(ctx, rightX, -finLen * 0.5, barThick, finLen, 1.4);
  ctx.fillStyle = PALETTE.accent;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Center harmonic tuning node
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2.0, s * 0.04), 0, Math.PI * 2);
  ctx.fillStyle = '#0D121D';
  ctx.fill();
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.restore();
}

/**
 * Phase shifter ('phase_pi' vs 'phase_half_pi'):
 * - phase_pi: Neon magenta/coral chamfered crystal + 180° half-turn arc + bold `π`
 * - phase_half_pi: Neon emerald/mint chamfered crystal + 90° quarter-turn arc + crisp `π/2`
 */
function drawPhaseShifter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  mode: 'pi' | 'half_pi',
): void {
  const isHalf = mode === 'half_pi';
  const half = s * 0.32;
  const chamfer = s * 0.095;

  ctx.save();
  ctx.translate(cx, cy);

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

  const primary = isHalf ? PALETTE.emerald : PALETTE.magenta;
  const crystalGrad = ctx.createLinearGradient(-half, -half, half, half);
  crystalGrad.addColorStop(
    0,
    isHalf ? 'rgba(52, 211, 153, 0.32)' : 'rgba(244, 63, 94, 0.3)',
  );
  crystalGrad.addColorStop(0.5, 'rgba(13, 20, 35, 0.88)');
  crystalGrad.addColorStop(
    1,
    isHalf ? 'rgba(34, 211, 238, 0.26)' : 'rgba(190, 24, 93, 0.34)',
  );
  ctx.fillStyle = crystalGrad;
  ctx.fill();

  const strokeGrad = ctx.createLinearGradient(-half, -half, half, half);
  strokeGrad.addColorStop(0, isHalf ? PALETTE.emerald : PALETTE.magenta);
  strokeGrad.addColorStop(1, isHalf ? PALETTE.accent : '#FB7185');
  ctx.shadowColor = primary;
  ctx.shadowBlur = 7;
  ctx.strokeStyle = strokeGrad;
  ctx.lineWidth = Math.max(1.6, s * 0.032);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Phase-angle geometric arc cue: 180° (π) vs 90° (π/2)
  const arcR = half * 0.72;
  ctx.strokeStyle = isHalf
    ? 'rgba(110, 231, 183, 0.42)'
    : 'rgba(253, 164, 175, 0.4)';
  ctx.lineWidth = Math.max(1.1, s * 0.02);
  ctx.beginPath();
  if (isHalf) {
    // 90° quarter arc (top-right quadrant)
    ctx.arc(0, 0, arcR, -Math.PI * 0.5, 0);
  } else {
    // 180° half arc (top semicircle)
    ctx.arc(0, 0, arcR, Math.PI, 0);
  }
  ctx.stroke();

  const fontSize = Math.max(
    isHalf ? 8.5 : 12,
    Math.min(isHalf ? 13.5 : 22, Math.round(s * (isHalf ? 0.21 : 0.34))),
  );
  ctx.fillStyle = isHalf ? '#D1FAE5' : '#FCE7F3';
  ctx.shadowColor = primary;
  ctx.shadowBlur = 6;
  ctx.font = isHalf
    ? `700 ${fontSize}px ${FONT_STACK}`
    : `700 ${fontSize}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isHalf ? 'π/2' : 'π', 0, 1);

  ctx.restore();
}

/**
 * Energy shifter ('energy_shifter'):
 * Electric-violet diamond accelerator toggling E1 <-> E2, flaring brightly on transition.
 */
function drawEnergyShifter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  triggered: boolean,
  pulse: number,
  toEnergy: EnergyLevel,
): void {
  const r = s * 0.34;
  ctx.save();
  ctx.translate(cx, cy);

  // Active energy transition bloom aura
  if (triggered && pulse > 0.02) {
    const auraR = r * (1.45 + pulse * 0.45);
    const auraRgb = toEnergy === 2 ? '167, 139, 250' : '34, 211, 238';
    const aura = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, auraR);
    aura.addColorStop(0, `rgba(255, 255, 255, ${(0.45 * pulse).toFixed(3)})`);
    aura.addColorStop(0.45, `rgba(${auraRgb}, ${(0.42 * pulse).toFixed(3)})`);
    aura.addColorStop(1, `rgba(${auraRgb}, 0)`);
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer violet diamond housing
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r, 0);
  ctx.lineTo(0, r);
  ctx.lineTo(-r, 0);
  ctx.closePath();

  const fillGrad = ctx.createLinearGradient(-r, -r, r, r);
  fillGrad.addColorStop(0, 'rgba(167, 139, 250, 0.32)');
  fillGrad.addColorStop(0.5, 'rgba(19, 17, 42, 0.88)');
  fillGrad.addColorStop(1, 'rgba(34, 211, 238, 0.24)');
  ctx.fillStyle = fillGrad;
  ctx.fill();

  const rimColor =
    triggered && pulse > 0.15
      ? toEnergy === 2
        ? '#E9D5FF'
        : '#A5F3FC'
      : PALETTE.violet;
  ctx.shadowColor = PALETTE.violet;
  ctx.shadowBlur = triggered ? 12 : 8;
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = Math.max(1.7, s * 0.034);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Inner concentric accelerator ring
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(196, 181, 253, 0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Micro up/down energy chevrons at top & bottom tips
  const tipOff = r * 0.72;
  const chev = Math.max(2.2, s * 0.042);
  ctx.strokeStyle = 'rgba(233, 213, 255, 0.78)';
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-chev, -tipOff + chev * 0.65);
  ctx.lineTo(0, -tipOff - chev * 0.35);
  ctx.lineTo(chev, -tipOff + chev * 0.65);
  ctx.moveTo(-chev, tipOff - chev * 0.65);
  ctx.lineTo(0, tipOff + chev * 0.35);
  ctx.lineTo(chev, tipOff - chev * 0.65);
  ctx.stroke();

  // Crisp center `E` glyph
  const fontSize = Math.max(9, Math.min(14.5, Math.round(s * 0.22)));
  ctx.fillStyle = '#F5F3FF';
  ctx.shadowColor = PALETTE.violet;
  ctx.shadowBlur = 5;
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('E', 0, 0.5);

  ctx.restore();
}

/**
 * Quantum observer: Amber Gold (#F59E0B) electromagnetic coil ring + sensor LED pod.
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
  const outerR = s * 0.315;
  const innerR = s * 0.195;
  const coilMidR = (outerR + innerR) * 0.5;
  const coilThick = outerR - innerR;

  ctx.save();
  ctx.translate(cx, cy);

  if (triggered) {
    const hum = reducedMotion ? 1 : 0.78 + 0.22 * Math.sin(nowMs * 0.01);
    const fieldR = outerR * (1.35 + pulse * 0.22);
    const aura = ctx.createRadialGradient(0, 0, innerR * 0.5, 0, 0, fieldR);
    aura.addColorStop(0, `rgba(${DECOHERENT_COLOR.rgb}, ${(0.32 * hum).toFixed(3)})`);
    aura.addColorStop(1, `rgba(${DECOHERENT_COLOR.rgb}, 0)`);
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, fieldR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dark housing rim
  ctx.beginPath();
  ctx.arc(0, 0, outerR + 1.2, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Amber-gold coil torus
  ctx.shadowColor = `rgba(${DECOHERENT_COLOR.rgb}, ${triggered ? 0.75 : 0.35})`;
  ctx.shadowBlur = triggered ? 10 : 4;
  ctx.beginPath();
  ctx.arc(0, 0, coilMidR, 0, Math.PI * 2);
  ctx.strokeStyle = DECOHERENT_COLOR.hex;
  ctx.lineWidth = coilThick;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Fine coil windings
  const windings = 16;
  ctx.strokeStyle = 'rgba(9, 13, 20, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < windings; i++) {
    const a = (i * Math.PI * 2) / windings;
    ctx.moveTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
    ctx.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
  }
  ctx.stroke();

  // Inner clear optical bore + sensor cross
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(9, 13, 20, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const ret = innerR * 0.58;
  ctx.strokeStyle = triggered
    ? DECOHERENT_COLOR.coreHex
    : 'rgba(245, 158, 11, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-ret, 0);
  ctx.lineTo(ret, 0);
  ctx.moveTo(0, -ret);
  ctx.lineTo(0, ret);
  ctx.stroke();

  // Sensor LED pod at top-right
  const ledX = outerR * 0.8;
  const ledY = -outerR * 0.8;
  const ledR = Math.max(2.6, s * 0.062);

  if (triggered) {
    const ledGlow = ctx.createRadialGradient(ledX, ledY, 0, ledX, ledY, ledR * 3.2);
    ledGlow.addColorStop(0, `rgba(${DECOHERENT_COLOR.rgb}, 0.95)`);
    ledGlow.addColorStop(1, `rgba(${DECOHERENT_COLOR.rgb}, 0)`);
    ctx.fillStyle = ledGlow;
    ctx.beginPath();
    ctx.arc(ledX, ledY, ledR * 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.beginPath();
  ctx.arc(ledX, ledY, ledR + 1, 0, Math.PI * 2);
  ctx.fillStyle = '#090D14';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(ledX, ledY, ledR, 0, Math.PI * 2);
  ctx.fillStyle = triggered ? DECOHERENT_COLOR.hex : '#475569';
  ctx.fill();

  if (triggered) {
    ctx.beginPath();
    ctx.arc(ledX - ledR * 0.25, ledY - ledR * 0.25, ledR * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = DECOHERENT_COLOR.coreHex;
    ctx.fill();
  }

  ctx.restore();
}
