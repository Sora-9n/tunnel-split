import { useEffect, useState } from 'react';
import type { StageDefinition } from '../stages';

export interface HintDrawerProps {
  readonly stage: StageDefinition;
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

export function HintDrawer({ stage, isOpen, onClose }: HintDrawerProps) {
  const [hintRevealed, setHintRevealed] = useState(false);

  // Reset hint disclosure whenever the player moves to another stage
  useEffect(() => {
    setHintRevealed(false);
  }, [stage.id]);

  if (!isOpen) {
    return null;
  }

  return (
    <aside
      className="ts-hint-drawer"
      role="region"
      aria-label="ステージ情報とヒント"
    >
      <div className="ts-hint-header">
        <div className="ts-hint-heading">
          <span className="ts-hint-code">BRIEFING // {stage.subtitleEn}</span>
          <h2 className="ts-hint-title">{stage.title}</h2>
        </div>
        <button
          type="button"
          className="ts-icon-close"
          onClick={onClose}
          aria-label="ヒントドロワーを閉じる"
        >
          ×
        </button>
      </div>

      <div className="ts-hint-body">
        <div className="ts-hint-section">
          <span className="ts-hint-section-label">GOAL / 目標</span>
          <p className="ts-hint-goal">{stage.goal}</p>
        </div>

        {stage.featuredGimmicks.length > 0 ? (
          <div className="ts-hint-section">
            <span className="ts-hint-section-label">OPTICAL ELEMENTS</span>
            <div className="ts-gimmick-tags" role="list" aria-label="登場ギミック">
              {stage.featuredGimmicks.map((tag) => (
                <span key={tag} className="ts-gimmick-tag" role="listitem">
                  {tag}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        <div className="ts-hint-section">
          <button
            type="button"
            className="ts-hint-toggle-btn"
            aria-expanded={hintRevealed}
            onClick={() => setHintRevealed((prev) => !prev)}
          >
            <span>{hintRevealed ? 'ヒントを隠す' : 'ヒントを表示'}</span>
            <span className="ts-hint-toggle-tag">HINT</span>
          </button>

          {hintRevealed ? (
            <p className="ts-hint-text" role="note">
              {stage.hint}
            </p>
          ) : null}
        </div>

        <div className="ts-hint-section ts-controls-guide">
          <span className="ts-hint-section-label">CONTROLS / 操作ガイド</span>
          <dl className="ts-controls-list">
            <div className="ts-controls-item">
              <dt>クリック</dt>
              <dd>空きマスに配置 ／ 配置済みパーツを回転</dd>
            </div>
            <div className="ts-controls-item">
              <dt>右クリック</dt>
              <dd>配置済みパーツを回収</dd>
            </div>
            <div className="ts-controls-item">
              <dt>
                <kbd className="ts-kbd">Space</kbd>
              </dt>
              <dd>波動を発射 ／ 停止</dd>
            </div>
            <div className="ts-controls-item">
              <dt>
                <kbd className="ts-kbd">R</kbd> / <kbd className="ts-kbd">P</kbd>
              </dt>
              <dd>盤面リセット ／ 位相ビュー切替</dd>
            </div>
            <div className="ts-controls-item">
              <dt>
                <kbd className="ts-kbd">Ctrl+Z</kbd> / <kbd className="ts-kbd">Y</kbd>
              </dt>
              <dd>元に戻す ／ やり直す</dd>
            </div>
          </dl>
        </div>
      </div>
    </aside>
  );
}
