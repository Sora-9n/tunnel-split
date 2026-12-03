import type { PlacedPiece } from '../engine';
import { pieceKindToInventoryKind } from '../stages';
import {
  getPhaseShifterModeLabel,
  isPhaseShifterPiece,
  isRotatablePiece,
  TOOL_META,
} from '../state';

export interface MobileActionBarProps {
  readonly selectedPiece: PlacedPiece | null;
  readonly isSimulating: boolean;
  readonly onRotateSelected: () => void;
  readonly onRemoveSelected: () => void;
  readonly onToggleSimulate: () => void;
}

export function MobileActionBar({
  selectedPiece,
  isSimulating,
  onRotateSelected,
  onRemoveSelected,
  onToggleSimulate,
}: MobileActionBarProps) {
  const isEditable = selectedPiece !== null && !selectedPiece.fixed;
  const canRotate = isEditable && isRotatablePiece(selectedPiece.kind);
  const isPhaseShifter =
    selectedPiece !== null && isPhaseShifterPiece(selectedPiece.kind);
  const phaseMode = selectedPiece
    ? getPhaseShifterModeLabel(selectedPiece.kind)
    : null;
  const selectedLabel = selectedPiece
    ? TOOL_META[pieceKindToInventoryKind(selectedPiece.kind)].jaLabel
    : null;

  const rotateLabel = isPhaseShifter ? '切替 (π / π/2)' : '回転';
  const rotateAriaLabel = isPhaseShifter
    ? '選択中の位相シフターを切替 (π / π/2)'
    : '選択中のパーツを回転';
  const rotateTitle = isPhaseShifter
    ? '位相シフト量を π ⇄ +π/2 で切替'
    : '選択中のパーツを回転';

  return (
    <div className="ts-mobile-bar" role="toolbar" aria-label="モバイル選択パーツ操作">
      <div className="ts-mobile-selection" aria-live="polite">
        {selectedPiece ? (
          <>
            <span className="ts-mobile-selection-name">
              <span className="ts-mobile-selection-label">{selectedLabel}</span>
              {phaseMode ? (
                <span className="ts-mobile-mode-pill">{phaseMode}</span>
              ) : null}
            </span>
            <span className="ts-mobile-selection-coord">
              ({selectedPiece.x}, {selectedPiece.y})
              {selectedPiece.fixed ? ' 固定' : ''}
            </span>
          </>
        ) : (
          <span className="ts-mobile-selection-hint">
            盤面タップで配置・選択
          </span>
        )}
      </div>

      <div className="ts-mobile-actions">
        <button
          type="button"
          className={`ts-mobile-btn${
            isPhaseShifter && canRotate ? ' ts-mobile-btn--phase' : ''
          }`}
          style={{ minHeight: '44px', minWidth: '44px' }}
          disabled={!canRotate}
          onClick={onRotateSelected}
          aria-label={rotateAriaLabel}
          title={rotateTitle}
        >
          {isPhaseShifter ? (
            <svg
              className="ts-icon"
              viewBox="0 0 18 18"
              width="14"
              height="14"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M4 6.5h9.5M11 4l2.5 2.5L11 9M14 11.5H4.5M7 9l-2.5 2.5L7 14"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : (
            <svg
              className="ts-icon"
              viewBox="0 0 18 18"
              width="15"
              height="15"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M14 9a5 5 0 1 1-1.5-3.5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
              <path
                d="M12.5 2.5v3.2H9.3"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
          <span>{rotateLabel}</span>
        </button>

        <button
          type="button"
          className="ts-mobile-btn ts-mobile-btn--danger"
          style={{ minHeight: '44px', minWidth: '44px' }}
          disabled={!isEditable}
          onClick={onRemoveSelected}
          aria-label="選択中のパーツを回収"
        >
          <svg
            className="ts-icon"
            viewBox="0 0 18 18"
            width="15"
            height="15"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M4.5 5.5h9M7 5.5V4h4v1.5M6 5.5l.6 8.5h4.8l.6-8.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>回収</span>
        </button>

        <button
          type="button"
          className={`ts-mobile-btn ts-mobile-btn--primary${
            isSimulating ? ' ts-mobile-btn--running' : ''
          }`}
          style={{ minHeight: '44px', minWidth: '44px' }}
          aria-pressed={isSimulating}
          onClick={onToggleSimulate}
          aria-label={isSimulating ? '波動を停止' : '波動を発射'}
        >
          <span>{isSimulating ? '停止' : '発射'}</span>
        </button>
      </div>
    </div>
  );
}
