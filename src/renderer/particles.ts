import type { InterferenceKind } from '../engine';
import { PALETTE } from '../styles/palette';
import type { BoardMetrics } from './types';

type RippleKind = InterferenceKind | 'observer';

interface RippleSlot {
  active: boolean;
  cellX: number;
  cellY: number;
  kind: RippleKind;
  birthMs: number;
  durationMs: number;
  strength: number;
}

interface ParticleSlot {
  active: boolean;
  targetCellX: number;
  targetCellY: number;
  startAngle: number;
  angularSpeed: number;
  startRadiusCells: number;
  endRadiusCells: number;
  birthMs: number;
  durationMs: number;
  sizePx: number;
  color: string;
}

const MAX_RIPPLES = 48;
const MAX_PARTICLES = 180;

const CONVERGENCE_COLORS: readonly string[] = [
  PALETTE.viridian,
  PALETTE.accent,
  PALETTE.board,
  '#35A378',
  '#EAE6DC',
];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Pooled transient visual effects manager for interference ripples/flashes,
 * observer pulses, and detector satisfaction convergence micro-particles.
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
        durationMs: 520,
        strength: 1,
      });
    }
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        targetCellX: 0,
        targetCellY: 0,
        startAngle: 0,
        angularSpeed: 0,
        startRadiusCells: 0.7,
        endRadiusCells: 0.24,
        birthMs: 0,
        durationMs: 650,
        sizePx: 2.5,
        color: PALETTE.viridian,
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
  ): void {
    const slot = this.ripples[this.rippleCursor];
    this.rippleCursor = (this.rippleCursor + 1) % MAX_RIPPLES;
    if (!slot) {
      return;
    }
    slot.active = true;
    slot.cellX = cellX;
    slot.cellY = cellY;
    slot.kind = kind;
    slot.birthMs = nowMs;
    slot.durationMs = kind === 'constructive' ? 540 : 480;
    slot.strength = Math.max(0.5, Math.min(1.5, strength));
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
    slot.durationMs = 420;
    slot.strength = 1;
  }

  /**
   * Spawns pooled ceramic / viridian / cobalt micro-particles spiraling into
   * a detector ring when it transitions to satisfied.
   */
  public spawnDetectorConvergence(
    cellX: number,
    cellY: number,
    nowMs: number,
    reducedMotion: boolean,
  ): void {
    if (reducedMotion) {
      return;
    }
    const count = 18;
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
      slot.targetCellX = cellX;
      slot.targetCellY = cellY;
      slot.startAngle = (i / count) * Math.PI * 2 + (r1 - 0.5) * 0.35;
      slot.angularSpeed = (2.1 + r2 * 1.4) * (i % 2 === 0 ? 1 : -1);
      slot.startRadiusCells = 0.62 + r1 * 0.38;
      slot.endRadiusCells = 0.2 + r3 * 0.08;
      slot.birthMs = nowMs + r2 * 70;
      slot.durationMs = 520 + r3 * 240;
      slot.sizePx = 1.8 + r1 * 2.1;
      slot.color = CONVERGENCE_COLORS[i % CONVERGENCE_COLORS.length] ?? PALETTE.viridian;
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
        // Brief cobalt constructive flash + crisp expanding cobalt ring
        const maxR = cellSize * (0.58 * r.strength);
        const radius = reducedMotion ? cellSize * 0.36 : cellSize * 0.1 + maxR * easeOut;

        // Inner flash glow (decays quickly)
        const flashAlpha = Math.max(0, 1 - t * 2.4) * 0.32;
        if (flashAlpha > 0.01) {
          const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, cellSize * 0.42);
          glow.addColorStop(0, `rgba(27, 73, 196, ${flashAlpha.toFixed(3)})`);
          glow.addColorStop(1, 'rgba(27, 73, 196, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(cx, cy, cellSize * 0.42, 0, Math.PI * 2);
          ctx.fill();
        }

        // Primary cobalt ring
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(27, 73, 196, ${(0.82 * fade).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.2, (1 - t * 0.6) * 2.8);
        ctx.stroke();

        // Secondary harmonic inner ring
        if (!reducedMotion && t > 0.1) {
          const innerR = Math.max(2, radius * 0.66);
          ctx.beginPath();
          ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(27, 73, 196, ${(0.38 * fade).toFixed(3)})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      } else if (r.kind === 'destructive') {
        // Muted copper/graphite destructive cancellation ripple + subtle cross mark
        const maxR = cellSize * 0.48;
        const radius = reducedMotion ? cellSize * 0.3 : cellSize * 0.14 + maxR * easeOut;

        // Dashed muted graphite-copper cancellation ring
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(85, 89, 102, ${(0.72 * fade).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.2, (1 - t * 0.5) * 2.2);
        ctx.setLineDash([4, 3]);
        ctx.stroke();

        // Inner copper cancellation flash cross
        ctx.setLineDash([]);
        const crossAlpha = Math.max(0, 1 - t * 1.6) * 0.78;
        if (crossAlpha > 0.02) {
          const arm = cellSize * (0.14 + (reducedMotion ? 0 : easeOut * 0.06));
          ctx.strokeStyle = `rgba(200, 67, 43, ${crossAlpha.toFixed(3)})`;
          ctx.lineWidth = 1.8;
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
          : cellSize * 0.12 + cellSize * 0.42 * easeOut;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(85, 89, 102, ${(0.55 * fade).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        // Observer trigger copper EM pulse
        const radius = reducedMotion
          ? cellSize * 0.38
          : cellSize * 0.26 + cellSize * 0.36 * easeOut;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(200, 67, 43, ${(0.75 * fade).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.2, 2.2 * (1 - t * 0.5));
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
      // Smooth spiral inward with cubic ease-in-out
      const easeInOut = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const radiusPx =
        (p.startRadiusCells + (p.endRadiusCells - p.startRadiusCells) * easeInOut) *
        cellSize;
      const angle = p.startAngle + p.angularSpeed * t;

      const cx = originX + (p.targetCellX + 0.5) * cellSize;
      const cy = originY + (p.targetCellY + 0.5) * cellSize;
      const px = cx + Math.cos(angle) * radiusPx;
      const py = cy + Math.sin(angle) * radiusPx;

      // Fade in quickly, settle into detector ring cleanly
      const alpha = t < 0.18 ? t / 0.18 : 1 - (t - 0.18) / 0.82;
      const size = p.sizePx * (1 - t * 0.45);

      ctx.save();
      ctx.globalAlpha = clamp01(alpha) * 0.92;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(0.8, size), 0, Math.PI * 2);
      ctx.fill();

      // Tiny crisp rim on bright ceramic micro-particles for contrast on light board
      if (p.color === PALETTE.board || p.color === '#EAE6DC') {
        ctx.strokeStyle = 'rgba(15, 122, 82, 0.45)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private nextRand(): number {
    // Fast deterministic LCG
    this.particleSeed = (this.particleSeed * 1664525 + 1013904223) >>> 0;
    return this.particleSeed / 4294967296;
  }
}
