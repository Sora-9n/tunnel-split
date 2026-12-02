import type { StageDefinition } from '../stages';
import type { StageProgress } from '../state';

export interface HeaderBarProps {
  readonly stage: StageDefinition;
  readonly totalStages: number;
  readonly stageProgress?: StageProgress;
  readonly phaseView: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly canReset: boolean;
  readonly hintOpen: boolean;
  readonly muted: boolean;
  readonly forceMuted: boolean;
  readonly onOpenStageSelect: () => void;
  readonly onTogglePhaseView: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onReset: () => void;
  readonly onToggleHint: () => void;
  readonly onToggleMute: () => void;
}

function formatStageNumber(num: number): string {
  return String(num).padStart(2, '0');
}

export function HeaderBar({
  stage,
  totalStages,
  stageProgress,
  phaseView,
  canUndo,
  canRedo,
  canReset,
  hintOpen,
  muted,
  forceMuted,
  onOpenStageSelect,
  onTogglePhaseView,
  onUndo,
  onRedo,
  onReset,
  onToggleHint,
  onToggleMute,
}: HeaderBarProps) {
  const effectiveMuted = forceMuted || muted;
  const stageCode = `STAGE ${formatStageNumber(stage.number)} / ${formatStageNumber(totalStages)}`;

  return (
    <header className="ts-header" aria-label="ゲームヘッダー">
      <div className="ts-header-left">
        <div className="ts-brand">
          <span className="ts-brand-title">TUNNEL SPLIT</span>
          <span className="ts-brand-sub" aria-hidden="true">
            OPTICAL BENCH
          </span>
        </div>

        <button
          type="button"
          className="ts-stage-btn"
          onClick={onOpenStageSelect}
          aria-label={`ステージ選択を開く（現在: ${stageCode} ${stage.title}）`}
        >
          <span className="ts-stage-btn-top">
            <span className="ts-stage-code">{stageCode}</span>
            <span className="ts-par-badge">PAR {stage.par}</span>
            {stageProgress?.parAchieved ? (
              <span className="ts-status-pill ts-status-pill--par" aria-label="PARクリア済み">
                ★ PAR
              </span>
            ) : stageProgress?.cleared ? (
              <span className="ts-status-pill ts-status-pill--clear" aria-label="クリア済み">
                ✓ CLEAR
              </span>
            ) : null}
          </span>
          <span className="ts-stage-btn-bottom">
            <span className="ts-stage-title">{stage.title}</span>
            <svg
              className="ts-icon ts-icon--chevron"
              viewBox="0 0 16 16"
              width="14"
              height="14"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M4 6l4 4 4-4"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </button>
      </div>

      <nav className="ts-header-actions" aria-label="盤面操作と表示切替">
        <button
          type="button"
          className={`ts-action-btn ts-action-btn--phase${phaseView ? ' ts-action-btn--active' : ''}`}
          aria-pressed={phaseView}
          aria-label={`位相ビューを${phaseView ? 'オフ' : 'オン'}にする`}
          onClick={onTogglePhaseView}
          title="PHASE VIEW (P)"
        >
          <svg
            className="ts-icon"
            viewBox="0 0 18 18"
            width="16"
            height="16"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M2 9c2-4.5 4-4.5 6 0s4 4.5 6 0c.7-1.6 1.3-2.5 2-2.8"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
          <span className="ts-action-label">PHASE VIEW</span>
        </button>

        <div className="ts-action-group" role="group" aria-label="履歴操作">
          <button
            type="button"
            className="ts-action-btn"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label="元に戻す (Undo)"
            title="元に戻す (Ctrl+Z)"
          >
            <svg
              className="ts-icon"
              viewBox="0 0 18 18"
              width="16"
              height="16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M6.5 4.5L3 8l3.5 3.5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M3.5 8H11a4 4 0 1 1 0 8H8.5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
            <span className="ts-action-label">戻す</span>
          </button>

          <button
            type="button"
            className="ts-action-btn"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label="やり直す (Redo)"
            title="やり直す (Ctrl+Y)"
          >
            <svg
              className="ts-icon"
              viewBox="0 0 18 18"
              width="16"
              height="16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M11.5 4.5L15 8l-3.5 3.5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M14.5 8H7a4 4 0 1 0 0 8h2.5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
            <span className="ts-action-label">進む</span>
          </button>

          <button
            type="button"
            className="ts-action-btn"
            disabled={!canReset}
            onClick={onReset}
            aria-label="盤面をリセット"
            title="リセット (戻すで復元可能)"
          >
            <svg
              className="ts-icon"
              viewBox="0 0 18 18"
              width="16"
              height="16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M14.5 9A5.5 5.5 0 1 1 12.9 5.1"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
              <path
                d="M13 2.5v3.2H9.8"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="ts-action-label">リセット</span>
          </button>
        </div>

        <button
          type="button"
          className={`ts-action-btn${hintOpen ? ' ts-action-btn--active' : ''}`}
          aria-pressed={hintOpen}
          aria-expanded={hintOpen}
          aria-label={`ヒントドロワーを${hintOpen ? '閉じる' : '開く'}`}
          onClick={onToggleHint}
          title="ヒント・操作ガイド (H)"
        >
          <svg
            className="ts-icon"
            viewBox="0 0 18 18"
            width="16"
            height="16"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="9" cy="9" r="6.75" stroke="currentColor" strokeWidth="1.6" />
            <path
              d="M7.2 7.2a1.9 1.9 0 0 1 3.6.7c0 1.2-1.8 1.4-1.8 2.6"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle cx="9" cy="12.9" r="0.9" fill="currentColor" />
          </svg>
          <span className="ts-action-label">ヒント</span>
        </button>

        <button
          type="button"
          className={`ts-action-btn ts-action-btn--mute${
            effectiveMuted ? ' ts-action-btn--active' : ''
          }${forceMuted ? ' ts-action-btn--locked' : ''}`}
          aria-pressed={effectiveMuted}
          disabled={forceMuted}
          onClick={onToggleMute}
          aria-label={
            forceMuted
              ? 'URL指定によりミュート固定中 (MUTE URL)'
              : effectiveMuted
                ? 'ミュート解除'
                : 'ミュートにする'
          }
          title={forceMuted ? 'URLパラメータ (?mute=1) によりミュート固定' : '音声ミュート切替 (M)'}
        >
          {effectiveMuted ? (
            <svg
              className="ts-icon"
              viewBox="0 0 18 18"
              width="16"
              height="16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M3 7h3l4-3v10l-4-3H3V7z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <path
                d="M12.5 6.8l3.2 4.4M15.7 6.8l-3.2 4.4"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <svg
              className="ts-icon"
              viewBox="0 0 18 18"
              width="16"
              height="16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M3 7h3l4-3v10l-4-3H3V7z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <path
                d="M12.6 6.4a3.6 3.6 0 0 1 0 5.2M14.6 4.6a6.2 6.2 0 0 1 0 8.8"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          )}
          <span className="ts-action-label">
            {forceMuted ? 'MUTE (URL)' : effectiveMuted ? 'MUTE' : 'SOUND'}
          </span>
        </button>
      </nav>
    </header>
  );
}
