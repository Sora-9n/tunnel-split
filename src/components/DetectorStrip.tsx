import { useEffect, useRef } from 'react';
import {
  COHERENT_TAG,
  complexPhase,
  DEFAULT_DARK_MAX_INTENSITY,
  FLOAT_EPS,
  type DetectorHit,
  type EnergyLevel,
  type PlacedFixedCell,
  type SolveResult,
} from '../engine';
import { DECOHERENT_COLOR, phaseToNeonColor } from '../renderer';
import type { StageDefinition } from '../stages';
import { PALETTE } from '../styles/palette';

export interface DetectorStripProps {
  readonly stage: StageDefinition;
  readonly solveResult: SolveResult | null;
  readonly isSimulating?: boolean;
  readonly liveIntensities?: Readonly<Record<string, number>>;
  readonly currentTick?: number;
  readonly reducedMotion?: boolean;
}

type DetectorCell = Extract<
  PlacedFixedCell,
  { readonly kind: 'detector' | 'dark_detector' }
>;

function isDetectorCell(cell: PlacedFixedCell): cell is DetectorCell {
  return cell.kind === 'detector' || cell.kind === 'dark_detector';
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value * 100)));
}

interface WaveformSample {
  readonly intensity: number;
  readonly threshold: number;
  readonly isDark: boolean;
  readonly status: 'idle' | 'pass' | 'alert';
  readonly hasMeasurement: boolean;
  readonly phaseRad: number;
  readonly isDecoherent: boolean;
  readonly energy: EnergyLevel;
  readonly mixedEnergy: boolean;
  readonly reducedMotion: boolean;
}

function deriveWaveInfo(
  hits: readonly DetectorHit[],
  currentTick: number | undefined,
  isSimulating: boolean,
): {
  phaseRad: number;
  isDecoherent: boolean;
  energy: EnergyLevel;
  mixedEnergy: boolean;
} {
  const activeHits =
    isSimulating && currentTick !== undefined
      ? hits.filter((h) => h.tick <= currentTick + FLOAT_EPS)
      : hits;

  if (activeHits.length === 0) {
    return { phaseRad: 0, isDecoherent: false, energy: 1, mixedEnergy: false };
  }

  let hasDecoherent = false;
  let sumRe = 0;
  let sumIm = 0;
  let e1Intensity = 0;
  let e2Intensity = 0;
  let strongest: DetectorHit = activeHits[0]!;

  for (const h of activeHits) {
    if (h.energy === 2) {
      e2Intensity += h.intensity;
    } else {
      e1Intensity += h.intensity;
    }
    if (h.tag !== COHERENT_TAG) {
      hasDecoherent = true;
    } else {
      sumRe += h.amp.re;
      sumIm += h.amp.im;
    }
    if (h.intensity > strongest.intensity) {
      strongest = h;
    }
  }

  const mixedEnergy = e1Intensity > FLOAT_EPS && e2Intensity > FLOAT_EPS;
  const energy: EnergyLevel = e2Intensity > e1Intensity + FLOAT_EPS ? 2 : 1;

  if (hasDecoherent) {
    return { phaseRad: complexPhase(strongest.amp), isDecoherent: true, energy, mixedEnergy };
  }
  const magSq = sumRe * sumRe + sumIm * sumIm;
  if (magSq > 1e-6) {
    return { phaseRad: Math.atan2(sumIm, sumRe), isDecoherent: false, energy, mixedEnergy };
  }
  return { phaseRad: complexPhase(strongest.amp), isDecoherent: false, energy, mixedEnergy };
}

/**
 * Mini real-time oscilloscope canvas rendering threshold rails and phase-locked
 * standing/traveling sinusoid or flatline convergence.
 */
function OscilloscopeScreen({ sample }: { readonly sample: WaveformSample }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleRef = useRef<WaveformSample>(sample);
  sampleRef.current = sample;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    let rafId = 0;

    const draw = (nowMs: number) => {
      const s = sampleRef.current;
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(120, Math.round(rect.width || 220));
      const cssH = Math.max(36, Math.round(rect.height || 44));
      const dpr = Math.max(
        1,
        Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2),
      );
      const pxW = Math.round(cssW * dpr);
      const pxH = Math.round(cssH * dpr);
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Deep oscilloscope phosphor screen background
      ctx.fillStyle = '#070B12';
      ctx.fillRect(0, 0, cssW, cssH);

      const midY = cssH * 0.5;
      const maxAmpPx = cssH * 0.39;

      // 2. Faint phosphor graticule divisions
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const vDivs = 6;
      for (let i = 1; i < vDivs; i++) {
        const gx = Math.round((cssW * i) / vDivs) + 0.5;
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, cssH);
      }
      ctx.moveTo(0, Math.round(midY) + 0.5);
      ctx.lineTo(cssW, Math.round(midY) + 0.5);
      ctx.stroke();

      // 3. Target threshold reference rails (±sqrt(threshold))
      const threshAmp = Math.sqrt(Math.max(0.02, Math.min(1, s.threshold))) * maxAmpPx;
      const railColor = s.isDark
        ? s.status === 'alert'
          ? 'rgba(244, 63, 94, 0.55)'
          : 'rgba(52, 211, 153, 0.35)'
        : s.status === 'pass'
          ? 'rgba(52, 211, 153, 0.48)'
          : 'rgba(148, 163, 184, 0.3)';

      ctx.strokeStyle = railColor;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, midY - threshAmp);
      ctx.lineTo(cssW, midY - threshAmp);
      ctx.moveTo(0, midY + threshAmp);
      ctx.lineTo(cssW, midY + threshAmp);
      ctx.stroke();
      ctx.setLineDash([]);

      // 4. Determine waveform trace color & amplitude
      const ampNorm = s.hasMeasurement
        ? Math.sqrt(Math.max(0, Math.min(1.15, s.intensity)))
        : 0;
      const waveAmpPx = Math.min(maxAmpPx * 1.04, ampNorm * maxAmpPx);

      let strokeHex: string = PALETTE.muted;
      let strokeRgb = '148, 163, 184';
      if (!s.hasMeasurement) {
        strokeHex = 'rgba(148, 163, 184, 0.35)';
      } else if (s.isDark) {
        if (s.status === 'alert') {
          strokeHex = PALETTE.magenta;
          strokeRgb = '244, 63, 94';
        } else {
          strokeHex = PALETTE.emerald;
          strokeRgb = '52, 211, 153';
        }
      } else if (s.isDecoherent) {
        strokeHex = DECOHERENT_COLOR.hex;
        strokeRgb = DECOHERENT_COLOR.rgb;
      } else if (ampNorm > 0.02) {
        const phaseCol = phaseToNeonColor(s.phaseRad);
        strokeHex = phaseCol.hex;
        strokeRgb = phaseCol.rgb;
      }

      const tSec = s.reducedMotion ? 0 : nowMs * 0.001;
      const isE2 = s.energy === 2;
      const cycles = isE2 ? 5.25 : 3.5; // Exact 1.5× spatial frequency for E2 (k2/k1 = 1.5)
      const timeRate = isE2 ? 9.4 : 6.8;

      // 5. Draw live oscilloscope trace
      const drawTrace = (
        phaseShift: number,
        width: number,
        alpha: number,
        glow: boolean,
        overrideStroke?: string,
      ) => {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = overrideStroke ?? strokeHex;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (glow) {
          ctx.shadowColor = overrideStroke ?? strokeHex;
          ctx.shadowBlur = isE2 ? 10 : 8;
        }
        ctx.beginPath();
        const steps = Math.max(isE2 ? 72 : 48, Math.floor(cssW / (isE2 ? 1.8 : 2.5)));
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const x = u * cssW;
          // Smooth window taper at left/right bezel edges
          const windowEnv = Math.sin(u * Math.PI);
          const env = 0.25 + 0.75 * Math.pow(windowEnv, 0.45);
          let y = midY;
          if (waveAmpPx > 0.4) {
            if (s.isDecoherent) {
              // Classical decoherent carrier: double-frequency shimmer envelope
              const carrier =
                Math.sin(u * Math.PI * 2 * cycles - tSec * (timeRate + 0.7) + phaseShift) * 0.72 +
                Math.sin(u * Math.PI * 2 * (cycles * 1.6) + tSec * 5.2) * 0.28;
              y = midY + carrier * waveAmpPx * env;
            } else if (s.mixedEnergy) {
              // Incoherent E1 + E2 beating waveform (3.5 cycles + 5.25 cycles)
              const e1Val = Math.sin(u * Math.PI * 2 * 3.5 - tSec * 6.8 + s.phaseRad + phaseShift);
              const e2Val = Math.sin(u * Math.PI * 2 * 5.25 - tSec * 9.4 + s.phaseRad + phaseShift);
              y = midY + (e1Val * 0.52 + e2Val * 0.48) * waveAmpPx * env;
            } else {
              // Coherent standing/pulsing sine wave locked to arriving physical phase & energy
              const standingBeat = s.reducedMotion
                ? 1
                : 0.86 + 0.14 * Math.cos(tSec * (isE2 ? 5.6 : 4.2));
              const val = Math.sin(
                u * Math.PI * 2 * cycles - tSec * timeRate + s.phaseRad + phaseShift,
              );
              y = midY + val * waveAmpPx * env * standingBeat;
            }
          }
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      };

      if (s.hasMeasurement && waveAmpPx > 0.4) {
        // Subtle phosphor afterglow ghost trace
        if (!s.reducedMotion) {
          drawTrace(-0.5, 1.2, 0.26, false);
        }
        // Soft fill under envelope
        ctx.save();
        ctx.strokeStyle = `rgba(${strokeRgb}, 0.22)`;
        ctx.lineWidth = 4.5;
        drawTrace(0, 4.2, 0.24, false);
        ctx.restore();
        // Crisp primary luminous trace
        drawTrace(0, 1.85, 0.96, true);
        // High-energy sharp white-hot core highlight for E2
        if (isE2 || s.mixedEnergy) {
          drawTrace(0, 0.9, 0.72, false, '#FFFFFF');
        }
      } else {
        // Calm idle or dark-port 0% flatline convergence
        ctx.save();
        if (s.hasMeasurement && s.isDark && s.status === 'pass') {
          ctx.shadowColor = PALETTE.emerald;
          ctx.shadowBlur = 7;
          ctx.strokeStyle = PALETTE.emerald;
          ctx.lineWidth = 1.8;
        } else {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
          ctx.lineWidth = 1.2;
        }
        ctx.beginPath();
        ctx.moveTo(0, midY);
        ctx.lineTo(cssW, midY);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();

      if (!s.reducedMotion && s.hasMeasurement && waveAmpPx > 0.4) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw(performance.now());

    return () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [
    sample.energy,
    sample.hasMeasurement,
    sample.intensity,
    sample.isDark,
    sample.isDecoherent,
    sample.mixedEnergy,
    sample.phaseRad,
    sample.reducedMotion,
    sample.status,
    sample.threshold,
  ]);

  return <canvas ref={canvasRef} className="ts-osc-canvas" aria-hidden="true" />;
}

export function DetectorStrip({
  stage,
  solveResult,
  isSimulating = false,
  liveIntensities,
  currentTick,
  reducedMotion = false,
}: DetectorStripProps) {
  const detectors = stage.board.cells.filter(isDetectorCell);

  if (detectors.length === 0) {
    return null;
  }

  return (
    <section
      className="ts-detector-strip"
      aria-label="リアルタイム・オシロスコープ波形モニター"
      aria-live="polite"
    >
      {detectors.map((cell) => {
        const isDark = cell.kind === 'dark_detector';
        const threshold = isDark
          ? (cell.maxIntensity ?? DEFAULT_DARK_MAX_INTENSITY)
          : cell.targetIntensity;
        const targetPercent = clampPercent(threshold);
        const result = solveResult?.detectors[cell.id];
        const hasLive = liveIntensities !== undefined && cell.id in liveIntensities;
        const rawReceived = hasLive
          ? (liveIntensities[cell.id] ?? 0)
          : (result?.receivedIntensity ?? 0);
        const receivedPercent = clampPercent(rawReceived);

        const hasMeasurement = solveResult !== null || hasLive;
        let status: 'idle' | 'pass' | 'alert' = 'idle';

        if (hasMeasurement) {
          if (hasLive && isSimulating) {
            const liveSatisfied = isDark
              ? rawReceived <= threshold + FLOAT_EPS
              : rawReceived + FLOAT_EPS >= threshold;
            status = isDark
              ? liveSatisfied
                ? 'pass'
                : 'alert'
              : liveSatisfied
                ? 'pass'
                : 'idle';
          } else if (result) {
            status = result.satisfied ? 'pass' : 'alert';
          }
        }

        const { phaseRad, isDecoherent, energy, mixedEnergy } = deriveWaveInfo(
          result?.hits ?? [],
          currentTick,
          isSimulating,
        );

        const targetText = isDark ? `≤${targetPercent}%` : `≥${targetPercent}%`;
        const showEnergyBadge = hasMeasurement && rawReceived > 0.005 && (energy === 2 || mixedEnergy);

        return (
          <div
            key={cell.id}
            className={`ts-detector-card ts-detector-card--${status}${
              isDark ? ' ts-detector-card--dark' : ''
            }`}
          >
            <div className="ts-detector-head">
              <div className="ts-detector-id-group">
                <span
                  className={`ts-osc-led ts-osc-led--${status}`}
                  aria-hidden="true"
                />
                <span className="ts-detector-id">{cell.id}</span>
                <span className="ts-detector-kind">
                  {isDark ? 'NULL' : 'OSC'} · {targetText}
                </span>
                {showEnergyBadge ? (
                  <span className="ts-detector-energy-badge">
                    {mixedEnergy ? 'E1+E2' : 'E2'}
                  </span>
                ) : null}
              </div>
              <span className="ts-detector-value">
                {hasMeasurement ? `${receivedPercent}%` : '—'}
              </span>
            </div>

            <div
              className="ts-osc-wrap"
              role="meter"
              aria-label={`${cell.id} 波形モニター`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={hasMeasurement ? receivedPercent : 0}
              aria-valuetext={
                hasMeasurement
                  ? `${receivedPercent}%（基準 ${targetText}）`
                  : `待機中（基準 ${targetText}）`
              }
            >
              <OscilloscopeScreen
                sample={{
                  intensity: rawReceived,
                  threshold,
                  isDark,
                  status,
                  hasMeasurement,
                  phaseRad,
                  isDecoherent,
                  energy,
                  mixedEnergy,
                  reducedMotion,
                }}
              />
            </div>
          </div>
        );
      })}
    </section>
  );
}
