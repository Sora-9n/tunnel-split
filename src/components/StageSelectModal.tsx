import { useEffect, useRef } from 'react';
import { CHAPTERS, getStagesByChapter } from '../stages';
import {
  getChapterClearCount,
  getTotalProgress,
  isChapterUnlocked,
  isStageUnlocked,
  type PersistedState,
} from '../state';

export interface StageSelectModalProps {
  readonly isOpen: boolean;
  readonly currentStageId: string;
  readonly persistedState: PersistedState;
  readonly unlockAll: boolean;
  readonly onSelectStage: (stageId: string) => void;
  readonly onClose: () => void;
}

export function StageSelectModal({
  isOpen,
  currentStageId,
  persistedState,
  unlockAll,
  onSelectStage,
  onClose,
}: StageSelectModalProps) {
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const totalProgress = getTotalProgress(persistedState);

  const handleJumpToChapter = (chapterId: string) => {
    const el = sectionRefs.current[chapterId];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div
      className="ts-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="ts-modal ts-stage-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ts-stage-modal-title"
      >
        <div className="ts-modal-header">
          <div className="ts-modal-title-group">
            <span className="ts-modal-eyebrow">STAGE INDEX</span>
            <h2 id="ts-stage-modal-title" className="ts-modal-title">
              ステージ一覧
            </h2>
          </div>

          <div className="ts-modal-summary">
            <span className="ts-summary-chip">
              CLEAR <strong>{totalProgress.clearedCount}</strong> / {totalProgress.totalStages}
            </span>
            <span className="ts-summary-chip ts-summary-chip--par">
              PAR <strong>{totalProgress.parCount}</strong> / {totalProgress.totalStages}
            </span>
            {unlockAll ? (
              <span className="ts-summary-chip ts-summary-chip--unlock">
                UNLOCK ALL
              </span>
            ) : null}
            <button
              type="button"
              className="ts-icon-close"
              onClick={onClose}
              aria-label="ステージ一覧を閉じる"
            >
              ×
            </button>
          </div>
        </div>

        <nav className="ts-chapter-nav" aria-label="チャプタークイック移動">
          {CHAPTERS.map((chapter) => {
            const chapterStages = getStagesByChapter(chapter.id);
            const unlocked = isChapterUnlocked(chapter.id, persistedState, unlockAll);
            const chapterCleared = getChapterClearCount(chapter.id, persistedState);
            const hasCurrent = chapterStages.some((s) => s.id === currentStageId);

            return (
              <button
                key={chapter.id}
                type="button"
                className={`ts-chapter-jump${hasCurrent ? ' ts-chapter-jump--current' : ''}${
                  unlocked ? '' : ' ts-chapter-jump--locked'
                }`}
                onClick={() => handleJumpToChapter(chapter.id)}
                title={`${chapter.code} ${chapter.jaTitle}`}
              >
                <span className="ts-chapter-jump-code">{chapter.code}</span>
                <span className="ts-chapter-jump-count">
                  {chapterCleared}/{chapterStages.length}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="ts-stage-modal-body">
          {CHAPTERS.map((chapter) => {
            const chapterStages = getStagesByChapter(chapter.id);
            const unlocked = isChapterUnlocked(chapter.id, persistedState, unlockAll);
            const chapterCleared = getChapterClearCount(chapter.id, persistedState);
            const prevChapter = chapter.unlockRule
              ? CHAPTERS.find((item) => item.id === chapter.unlockRule?.prevChapterId)
              : undefined;

            return (
              <section
                key={chapter.id}
                ref={(node) => {
                  sectionRefs.current[chapter.id] = node;
                }}
                className={`ts-chapter-section${
                  unlocked ? '' : ' ts-chapter-section--locked'
                }`}
                aria-label={`${chapter.code} ${chapter.jaTitle}`}
              >
                <div className="ts-chapter-header">
                  <div className="ts-chapter-title-row">
                    <span className="ts-chapter-code">{chapter.code}</span>
                    <span className="ts-chapter-en">{chapter.enTitle}</span>
                    <h3 className="ts-chapter-ja">{chapter.jaTitle}</h3>
                  </div>

                  <div className="ts-chapter-meta">
                    {unlocked ? (
                      <span className="ts-chapter-progress">
                        {chapterCleared} / {chapterStages.length} CLEAR
                      </span>
                    ) : (
                      <span className="ts-chapter-lock-badge">
                        LOCKED · {prevChapter?.code ?? '前章'} を{' '}
                        {chapter.unlockRule?.minCleared ?? 0} 面クリアで解放
                      </span>
                    )}
                  </div>
                </div>

                <p className="ts-chapter-desc">{chapter.description}</p>

                <div className="ts-stage-grid">
                  {chapterStages.map((stage) => {
                    const stageUnlocked = isStageUnlocked(
                      stage,
                      persistedState,
                      unlockAll,
                    );
                    const progress = persistedState.stages[stage.id];
                    const isCurrent = stage.id === currentStageId;
                    const stageNum = String(stage.number).padStart(2, '0');

                    return (
                      <button
                        key={stage.id}
                        type="button"
                        className={`ts-stage-card${
                          isCurrent ? ' ts-stage-card--current' : ''
                        }${progress?.cleared ? ' ts-stage-card--cleared' : ''}${
                          stageUnlocked ? '' : ' ts-stage-card--locked'
                        }`}
                        disabled={!stageUnlocked}
                        aria-current={isCurrent ? 'step' : undefined}
                        aria-label={
                          stageUnlocked
                            ? `STAGE ${stageNum} ${stage.title} PAR ${stage.par}${
                                progress?.parAchieved
                                  ? ' PARクリア済み'
                                  : progress?.cleared
                                    ? ' クリア済み'
                                    : ''
                              }`
                            : `STAGE ${stageNum} ${stage.title} ロック中`
                        }
                        onClick={() => {
                          onSelectStage(stage.id);
                          onClose();
                        }}
                      >
                        <div className="ts-stage-card-top">
                          <span className="ts-stage-card-num">{stageNum}</span>
                          <div className="ts-stage-card-badges">
                            {!stageUnlocked ? (
                              <span className="ts-stage-lock-icon" aria-hidden="true">
                                LOCK
                              </span>
                            ) : null}
                            {progress?.cleared ? (
                              <span
                                className="ts-stage-check"
                                aria-label="クリア済み"
                              >
                                ✓
                              </span>
                            ) : null}
                            {progress?.parAchieved ? (
                              <span className="ts-stage-par-stamp">PAR</span>
                            ) : null}
                          </div>
                        </div>

                        <div className="ts-stage-card-title">{stage.title}</div>
                        <div className="ts-stage-card-sub">{stage.subtitleEn}</div>

                        <div className="ts-stage-card-footer">
                          <span className="ts-stage-card-par">PAR {stage.par}</span>
                          <span className="ts-stage-card-best">
                            {progress && progress.bestPieces !== null
                              ? `BEST ${progress.bestPieces}`
                              : '—'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
