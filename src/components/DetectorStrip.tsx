import {
  DEFAULT_DARK_MAX_INTENSITY,
  FLOAT_EPS,
  type PlacedFixedCell,
  type SolveResult,
} from '../engine';
import type { StageDefinition } from '../stages';

export interface DetectorStripProps {
  readonly stage: StageDefinition;
  readonly solveResult: SolveResult | null;
  readonly isSimulating?: boolean;
  readonly liveIntensities?: Readonly<Record<string, number>>;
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

export function DetectorStrip({
  stage,
  solveResult,
  isSimulating = false,
  liveIntensities,
}: DetectorStripProps) {
  const detectors = stage.board.cells.filter(isDetectorCell);

  if (detectors.length === 0) {
    return null;
  }

  return (
    <section
      className="ts-detector-strip"
      aria-label="検出器ゲージ一覧"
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

        const statusLabel =
          status === 'pass'
            ? '達成'
            : status === 'alert'
              ? isDark
                ? '漏洩検出'
                : '強度不足'
              : isSimulating
                ? '計測中'
                : '待機中';

        const targetText = isDark ? `≤${targetPercent}%` : `≥${targetPercent}%`;

        return (
          <div
            key={cell.id}
            className={`ts-detector-card ts-detector-card--${status}${
              isDark ? ' ts-detector-card--dark' : ''
            }`}
          >
            <div className="ts-detector-head">
              <div className="ts-detector-id-group">
                <span className="ts-detector-id">{cell.id}</span>
                <span className="ts-detector-kind">
                  {isDark ? 'DARK PORT' : 'DETECTOR'}
                </span>
              </div>
              <span className={`ts-detector-status ts-detector-status--${status}`}>
                {statusLabel}
              </span>
            </div>

            <div className="ts-detector-metrics">
              <span className="ts-detector-value">
                {hasMeasurement ? `${receivedPercent}%` : '—'}
              </span>
              <span className="ts-detector-target">TARGET {targetText}</span>
            </div>

            <div
              className="ts-detector-meter"
              role="meter"
              aria-label={`${cell.id} 受光強度`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={hasMeasurement ? receivedPercent : 0}
              aria-valuetext={
                hasMeasurement
                  ? `${receivedPercent}%（目標 ${targetText}）`
                  : `未計測（目標 ${targetText}）`
              }
            >
              <div
                className="ts-detector-meter-fill"
                style={{ width: `${hasMeasurement ? receivedPercent : 0}%` }}
              />
              <div
                className="ts-detector-meter-threshold"
                style={{ left: `${targetPercent}%` }}
                aria-hidden="true"
              />
            </div>
          </div>
        );
      })}
    </section>
  );
}
