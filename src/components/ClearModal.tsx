import { useEffect } from 'react';
import type { StageDefinition } from '../stages';

export interface ClearModalProps {
  readonly isOpen: boolean;
  readonly stage: StageDefinition;
  readonly piecesUsed: number;
  readonly bestPieces?: number | null;
  readonly hasNextStage: boolean;
  readonly nextStageLocked?: boolean;
  readonly onNextStage: () => void;
  readonly onReviewBoard: () => void;
  readonly onOpenStageSelect: () => void;
}

export function ClearModal({
  isOpen,
  stage,
  piecesUsed,
  bestPieces,
  hasNextStage,
  nextStageLocked = false,
  onNextStage,
  onReviewBoard,
  onOpenStageSelect,
}: ClearModalProps) {
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onReviewBoard();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onReviewBoard]);

  if (!isOpen) {
    return null;
  }

  const isParClear = piecesUsed <= stage.par;
  const stageNum = String(stage.number).padStart(2, '0');

  return (
    <div
      className="ts-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onReviewBoard();
        }
      }}
    >
      <div
        className={`ts-modal ts-clear-modal${
          isParClear ? ' ts-clear-modal--par' : ' ts-clear-modal--clear'
        }`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ts-clear-modal-title"
      >
        <div className="ts-clear-stamp-wrap">
          <span
            className={`ts-clear-stamp${
              isParClear ? ' ts-clear-stamp--par' : ' ts-clear-stamp--clear'
            }`}
          >
            {isParClear ? 'PAR CLEAR' : 'STAGE CLEAR'}
          </span>
        </div>

        <p className="ts-clear-stage-code">
          STAGE {stageNum} // {stage.subtitleEn}
        </p>
        <h2 id="ts-clear-modal-title" className="ts-clear-stage-title">
          {stage.title}
        </h2>

        <div className="ts-clear-stats" aria-label="クリア記録">
          <div className="ts-clear-stat">
            <span className="ts-clear-stat-label">使用パーツ</span>
            <strong className="ts-clear-stat-value">{piecesUsed}</strong>
          </div>
          <div className="ts-clear-stat">
            <span className="ts-clear-stat-label">PAR</span>
            <strong className="ts-clear-stat-value">{stage.par}</strong>
          </div>
          {bestPieces !== undefined && bestPieces !== null ? (
            <div className="ts-clear-stat">
              <span className="ts-clear-stat-label">BEST</span>
              <strong className="ts-clear-stat-value">{bestPieces}</strong>
            </div>
          ) : null}
        </div>

        <p className="ts-clear-message">
          {isParClear
            ? 'PAR 以内の最小構成で全検出器を達成しました。'
            : `全検出器を達成しました。${stage.par} パーツ以内で PAR 達成になります。`}
        </p>

        <div className="ts-clear-actions">
          {hasNextStage ? (
            <button
              type="button"
              className="ts-btn ts-btn--primary"
              disabled={nextStageLocked}
              onClick={onNextStage}
            >
              {nextStageLocked ? '次チャプター未解放' : '次のステージへ'}
            </button>
          ) : null}

          <button
            type="button"
            className="ts-btn ts-btn--secondary"
            onClick={onReviewBoard}
          >
            盤面を見直す
          </button>

          <button
            type="button"
            className="ts-btn ts-btn--ghost"
            onClick={onOpenStageSelect}
          >
            ステージ一覧
          </button>
        </div>
      </div>
    </div>
  );
}
