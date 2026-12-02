import type { EnergyLevel, InterferenceKind } from '../engine';
import { PALETTE } from '../styles/palette';
import { DECOHERENT_COLOR } from './phaseColor';
import type { BoardMetrics } from './types';

type RippleKind = InterferenceKind | 'observer' | 'energy_up' | 'energy_down';

interface RippleSlot {
  active: boolean;
  cellX: number;
  cellY: number;
  kind: RippleKind;
  birthMs: number;
  durationMs: number;
  strength: number;
  colorRgb: string;
}

interface ParticleSlot {
  active: boolean;
  mode: 'converge' | 'dissipate';
  originCellX: number;
  originCellY: number;
  startAngle: number;
  angularSpeed: number;
  startRadiusCells: number;
  endRadiusCells: number;
  birthMs: number;
  durationMs: number;
  sizePx: number;
  color: string;
}

const MAX_RIPPLES = 56;
const MAX_PARTICLES = 240;

const CONVERGENCE_COLORS: readonly string[] = [
  PALETTE.emerald,
  PALETTE.accent,
  '#E0F2FE',
  '#6EE7B7',
];

const DISSIPATION_COLORS: readonly string[] = [
  PALETTE.magenta,
  '#FDA4AF',
  '#94A3B8',
  '#A78BFA',
];

const ENERGY_UP_COLORS: readonly string[] = [
  PALETTE.violet,
  '#E9D5FF',
  '#FFFFFF',
  PALETTE.accent,
];

const ENERGY_DOWN_COLORS: readonly string[] = [
  PALETTE.accent,
  '#A5F3FC',
  PALETTE.violet,
  '#E0F2FE',
];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Pooled transient neon effects manager for:
 * - High-luminance constructive flashes & amplification ripples
 * - Destructive cancellation ripples + evaporating scatter particles
 * - Amber-gold observer EM pulses
 * - Violet/cyan E1 <-> E2 energy transition rings & sparks
 * - Emerald/cyan detector convergence micro-particles
 */
export class EffectsPool {
  private readonly ripples: RippleSlot[] = [];
  private readonly particles: ParticleSlot[] = [];
  private rippleCursor = 0;
  private particleCursor = 0;
  private particleSeed = 1;

  constructor() {
    for (let i = 0; i < MAX_RIPPLES; i++) {
      this.ripples.push({
        active: false,
        cellX: 0,
        cellY: 0,
        kind: 'constructive',
        birthMs: 0,
        durationMs: 560,
        strength: 1,
        colorRgb: '34, 211, 238',
      });
    }
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        mode: 'converge',
        originCellX: 0,
        originCellY: 0,
        startAngle: 0,
        angularSpeed: 0,
        startRadiusCells: 0.7,
        endRadiusCells: 0.22,
        birthMs: 0,
        durationMs: 650,
        sizePx: 2.2,
        color: PALETTE.emerald,
      });
    }
  }

  public reset(): void {
    for (const r of this.ripples) {
      r.active = false;
    }
    for (const p of this.particles) {
      p.active = false;
    }
    this.rippleCursor = 0;
    this.particleCursor = 0;
  }

  public spawnInterference(
    cellX: number,
    cellY: number,
    kind: InterferenceKind,
    nowMs: number,
    strength = 1,
    colorRgb = '34, 211, 238',
    reducedMotion = false,
  ): void {
    const slot = this.ripples[this.rippleCursor];
    this.rippleCursor = (this.rippleCursor + 1) % MAX_RIPPLES;
    if (slot) {
      slot.active = true;
      slot.cellX = cellX;
      slot.cellY = cellY;
      slot.kind = kind;
      slot.birthMs = nowMs;
      slot.durationMs = kind === 'constructive' ? 620 : 560;
      slot.strength = Math.max(0.6, Math.min(1.5, strength));
      slot.colorRgb = kind === 'destructive' ? '244, 63, 94' : colorRgb;
    }

    // Destructive interference spawns evaporating scatter mist particles
    if (kind === 'destructive' && !reducedMotion) {
      this.spawnDissipationBurst(cellX, cellY, nowMs);
    }
  }

  public spawnObserverPulse(cellX: number, cellY: number, nowMs: number): void {
    const slot = this.ripples[this.rippleCursor];
    this.rippleCursor = (this.rippleCursor + 1) % MAX_RIPPLES;
    if (!slot) {
      return;
    }
    slot.active = true;
    slot.cellX = cellX;
    slot.cellY = cellY;
    slot.kind = 'observer';
    slot.birthMs = nowMs;
    slot.durationMs = 460;
    slot.strength = 1;
    slot.colorRgb = DECOHERENT_COLOR.rgb;
  }

  public spawnEnergyShift(
    cellX: number,
    cellY: number,
    toEnergy: EnergyLevel,
    nowMs: number,
    reducedMotion = false,
  ): void {
    const slot = this.ripples[this.rippleCursor];
    this.rippleCursor = (this.rippleCursor + 1) % MAX_RIPPLES;
    if (slot) {
      slot.active = true;
      slot.cellX = cellX;
      slot.cellY = cellY;
      slot.kind = toEnergy === 2 ? 'energy_up' : 'energy_down';
      slot.birthMs = nowMs;
      slot.durationMs = 520;
      slot.strength = 1;
      slot.colorRgb = toEnergy === 2 ? '167, 139, 250' : '34, 211, 238';
    }

    if (reducedMotion) {
      return;
    }
    const palette = toEnergy === 2 ? ENERGY_UP_COLORS : ENERGY_DOWN_COLORS;
    const count = 12;
    for (let i = 0; i < count; i++) {
      const pSlot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      if (!pSlot) {
        continue;
      }
      const r1 = this.nextRand();
      const r2 = this.nextRand();
      pSlot.active = true;
      pSlot.mode = toEnergy === 2 ? 'dissipate' : 'converge';
      pSlot.originCellX = cellX;
      pSlot.originCellY = cellY;
      pSlot.startAngle = (i / count) * Math.PI * 2 + (r1 - 0.5) * 0.25;
      pSlot.angularSpeed = (toEnergy === 2 ? 1.8 : -1.4) * (0.7 + r2 * 0.5);
      pSlot.startRadiusCells = toEnergy === 2 ? 0.14 : 0.48 + r1 * 0.14;
      pSlot.endRadiusCells = toEnergy === 2 ? 0.52 + r2 * 0.18 : 0.12;
      pSlot.birthMs = nowMs + r1 * 35;
      pSlot.durationMs = 420 + r2 * 160;
      pSlot.sizePx = 1.4 + r1 * 1.6;
      pSlot.color = palette[i % palette.length] ?? PALETTE.violet;
    }
  }

  public spawnDetectorConvergence(
    cellX: number,
    cellY: number,
    nowMs: number,
    reducedMotion: boolean,
  ): void {
    if (reducedMotion) {
      return;
    }
    const count = 20;
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      if (!slot) {
        continue;
      }
      const r1 = this.nextRand();
      const r2 = this.nextRand();
      const r3 = this.nextRand();

      slot.active = true;
      slot.mode = 'converge';
      slot.originCellX = cellX;
      slot.originCellY = cellY;
      slot.startAngle = (i / count) * Math.PI * 2 + (r1 - 0.5) * 0.35;
      slot.angularSpeed = (2.2 + r2 * 1.4) * (i % 2 === 0 ? 1 : -1);
      slot.startRadiusCells = 0.65 + r1 * 0.36;
      slot.endRadiusCells = 0.18 + r3 * 0.08;
      slot.birthMs = nowMs + r2 * 65;
      slot.durationMs = 520 + r3 * 220;
      slot.sizePx = 1.6 + r1 * 2.0;
      slot.color =
        CONVERGENCE_COLORS[i % CONVERGENCE_COLORS.length] ?? PALETTE.emerald;
    }
  }

  private spawnDissipationBurst(
    cellX: number,
    cellY: number,
    nowMs: number,
  ): void {
    const count = 16;
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      if (!slot) {
        continue;
      }
      const r1 = this.nextRand();
      const r2 = this.nextRand();
      const r3 = this.nextRand();

      slot.active = true;
      slot.mode = 'dissipate';
      slot.originCellX = cellX;
      slot.originCellY = cellY;
      slot.startAngle = (i / count) * Math.PI * 2 + (r1 - 0.5) * 0.4;
      slot.angularSpeed = (r2 - 0.5) * 1.1;
      slot.startRadiusCells = 0.08 + r1 * 0.08;
      slot.endRadiusCells = 0.45 + r3 * 0.42;
      slot.birthMs = nowMs + r2 * 45;
      slot.durationMs = 460 + r3 * 260;
      slot.sizePx = 1.5 + r1 * 2.2;
      slot.color =
        DISSIPATION_COLORS[i % DISSIPATION_COLORS.length] ?? PALETTE.magenta;
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    metrics: BoardMetrics,
    nowMs: number,
    reducedMotion: boolean,
  ): void {
    this.renderRipples(ctx, metrics, nowMs, reducedMotion);
    if (!reducedMotion) {
      this.renderParticles(ctx, metrics, nowMs);
    }
  }

  private renderRipples(
    ctx: CanvasRenderingContext2D,
    metrics: BoardMetrics,
    nowMs: number,
    reducedMotion: boolean,
  ): void {
    const { originX, originY, cellSize } = metrics;

    for (const r of this.ripples) {
      if (!r.active) {
        continue;
      }
      const elapsed = nowMs - r.birthMs;
      if (elapsed < 0) {
        continue;
      }
      if (elapsed >= r.durationMs) {
        r.active = false;
        continue;
      }

      const t = clamp01(elapsed / r.durationMs);
      const easeOut = 1 - (1 - t) * (1 - t);
      const fade = 1 - t;
      const cx = originX + (r.cellX + 0.5) * cellSize;
      const cy = originY + (r.cellY + 0.5) * cellSize;

      ctx.save();
      if (r.kind === 'constructive') {
        const maxR = cellSize * (0.68 * r.strength);
        const radius = reducedMotion ? cellSize * 0.38 : cellSize * 0.1 + maxR * easeOut;

        // High-luminance neon constructive flash bloom
        const flashAlpha = Math.max(0, 1 - t * 2.1) * 0.65;
        if (flashAlpha > 0.01) {
          const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, cellSize * 0.58);
          glow.addColorStop(0, `rgba(255, 255, 255, ${(flashAlpha * 0.85).toFixed(3)})`);
          glow.addColorStop(0.35, `rgba(${r.colorRgb}, ${(flashAlpha * 0.72).toFixed(3)})`);
          glow.addColorStop(1, `rgba(${r.colorRgb}, 0)`);
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(cx, cy, cellSize * 0.58, 0, Math.PI * 2);
          ctx.fill();
        }

        // Primary neon amplification ring
        ctx.shadowColor = `rgba(${r.colorRgb}, 0.85)`;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${r.colorRgb}, ${(0.95 * fade).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.4, (1 - t * 0.55) * 3.0);
        ctx.stroke();

        // Secondary harmonic ring
        if (!reducedMotion && t > 0.08) {
          const innerR = Math.max(2, radius * 0.62);
          ctx.shadowBlur = 0;
          ctx.beginPath();
          ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255, 255, 255, ${(0.52 * fade).toFixed(3)})`;
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }
      } else if (r.kind === 'destructive') {
        // Destructive cancellation dashed neon-coral ring + null cross
        const maxR = cellSize * 0.52;
        const radius = reducedMotion ? cellSize * 0.3 : cellSize * 0.14 + maxR * easeOut;

        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(244, 63, 94, ${(0.82 * fade).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.2, (1 - t * 0.45) * 2.2);
        ctx.setLineDash([4, 3]);
        ctx.stroke();

        ctx.setLineDash([]);
        const crossAlpha = Math.max(0, 1 - t * 1.5) * 0.9;
        if (crossAlpha > 0.02) {
          const arm = cellSize * (0.14 + (reducedMotion ? 0 : easeOut * 0.07));
          ctx.shadowColor = 'rgba(244, 63, 94, 0.75)';
          ctx.shadowBlur = 8;
          ctx.strokeStyle = `rgba(244, 63, 94, ${crossAlpha.toFixed(3)})`;
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cx - arm, cy - arm);
          ctx.lineTo(cx + arm, cy + arm);
          ctx.moveTo(cx + arm, cy - arm);
          ctx.lineTo(cx - arm, cy + arm);
          ctx.stroke();
        }
      } else if (r.kind === 'partial') {
        const radius = reducedMotion
          ? cellSize * 0.3
          : cellSize * 0.12 + cellSize * 0.44 * easeOut;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${r.colorRgb}, ${(0.65 * fade).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (r.kind === 'energy_up' || r.kind === 'energy_down') {
        const isUp = r.kind === 'energy_up';
        const flashAlpha = Math.max(0, 1 - t * 2.3) * 0.55;
        if (flashAlpha > 0.01) {
          const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, cellSize * 0.55);
          glow.addColorStop(0, `rgba(255, 255, 255, ${(flashAlpha * 0.85).toFixed(3)})`);
          glow.addColorStop(0.4, `rgba(${r.colorRgb}, ${(flashAlpha * 0.7).toFixed(3)})`);
          glow.addColorStop(1, `rgba(${r.colorRgb}, 0)`);
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(cx, cy, cellSize * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }

        // Primary transition ring (expanding for E1->E2, contracting for E2->E1)
        const radius = reducedMotion
          ? cellSize * 0.36
          : isUp
            ? cellSize * 0.14 + cellSize * 0.5 * easeOut
            : cellSize * 0.56 - cellSize * 0.36 * easeOut;

        ctx.shadowColor = `rgba(${r.colorRgb}, 0.85)`;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(2, radius), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${r.colorRgb}, ${(0.92 * fade).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.3, 2.6 * (1 - t * 0.45));
        ctx.stroke();

        // Crisp diamond shockwave accent matching the energy_shifter geometry
        if (!reducedMotion) {
          const dR = Math.max(3, radius * (isUp ? 0.76 : 1.12));
          ctx.shadowBlur = 0;
          ctx.beginPath();
          ctx.moveTo(cx, cy - dR);
          ctx.lineTo(cx + dR, cy);
          ctx.lineTo(cx, cy + dR);
          ctx.lineTo(cx - dR, cy);
          ctx.closePath();
          ctx.strokeStyle = `rgba(243, 232, 255, ${(0.58 * fade).toFixed(3)})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      } else {
        // Amber-gold observer EM pulse
        const radius = reducedMotion
          ? cellSize * 0.38
          : cellSize * 0.24 + cellSize * 0.38 * easeOut;
        ctx.shadowColor = `rgba(${DECOHERENT_COLOR.rgb}, 0.75)`;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${DECOHERENT_COLOR.rgb}, ${(0.85 * fade).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.2, 2.3 * (1 - t * 0.5));
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private renderParticles(
    ctx: CanvasRenderingContext2D,
    metrics: BoardMetrics,
    nowMs: number,
  ): void {
    const { originX, originY, cellSize } = metrics;

    for (const p of this.particles) {
      if (!p.active) {
        continue;
      }
      const elapsed = nowMs - p.birthMs;
      if (elapsed < 0) {
        continue;
      }
      if (elapsed >= p.durationMs) {
        p.active = false;
        continue;
      }

      const t = clamp01(elapsed / p.durationMs);
      const ease =
        p.mode === 'dissipate'
          ? 1 - (1 - t) * (1 - t)
          : t < 0.5
            ? 2 * t * t
            : 1 - Math.pow(-2 * t + 2, 2) / 2;

      const radiusPx =
        (p.startRadiusCells + (p.endRadiusCells - p.startRadiusCells) * ease) *
        cellSize;
      const angle = p.startAngle + p.angularSpeed * t;

      const cx = originX + (p.originCellX + 0.5) * cellSize;
      const cy = originY + (p.originCellY + 0.5) * cellSize;
      const px = cx + Math.cos(angle) * radiusPx;
      const py = cy + Math.sin(angle) * radiusPx;

      const alpha =
        p.mode === 'dissipate'
          ? (1 - t) * (1 - t * 0.4)
          : t < 0.16
            ? t / 0.16
            : 1 - (t - 0.16) / 0.84;
      const size = p.sizePx * (1 - t * 0.5);

      ctx.save();
      ctx.globalAlpha = clamp01(alpha) * 0.92;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = p.mode === 'dissipate' ? 6 : 8;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(0.75, size), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private nextRand(): number {
    this.particleSeed = (this.particleSeed * 1664525 + 1013904223) >>> 0;
    return this.particleSeed / 4294967296;
  }
}
