import type { PlacedPiece } from '../engine';
import {
  pieceKindToInventoryKind,
  type InventoryKind,
  type StageDefinition,
} from '../stages';
import {
  getPhaseShifterModeLabel,
  INVENTORY_ORDER,
  isPhaseShifterPiece,
  isRotatablePiece,
  TOOL_META,
} from '../state';

export interface PaletteBarProps {
  readonly stage: StageDefinition;
  readonly selectedTool: InventoryKind | null;
  readonly selectedPiece?: PlacedPiece | null;
  readonly remainingInventory: Readonly<Record<InventoryKind, number>>;
  readonly placedCount: number;
  readonly isSimulating: boolean;
  readonly onSelectTool: (tool: InventoryKind) => void;
  readonly onToggleSimulate: () => void;
  readonly onRotateSelected?: () => void;
  readonly onRemoveSelected?: () => void;
}

function ToolIcon({ kind }: { readonly kind: InventoryKind }) {
  switch (kind) {
    case 'mirror':
      return (
        <svg
          className="ts-tool-svg"
          viewBox="0 0 28 28"
          width="24"
          height="24"
          fill="none"
          aria-hidden="true"
        >
          <g transform="translate(14 14) rotate(-45)">
            {/* Opaque dark-titanium light-blocking backing */}
            <rect
              x="-10.5"
              y="-3.4"
              width="21"
              height="6.8"
              rx="1.2"
              fill="#1E293B"
              stroke="#64748B"
              strokeWidth="1.1"
            />
            {/* Backing hatch ticks */}
            <path
              d="M-6 0.2L-8 3.2M-2 0.2L-4 3.2M2 0.2L0 3.2M6 0.2L4 3.2"
              stroke="#94A3B8"
              strokeWidth="1"
              strokeLinecap="round"
            />
            {/* Polished 100% silver reflective face */}
            <rect x="-9.5" y="-3" width="19" height="2.6" rx="0.6" fill="#F8FAFC" />
            {/* Heavy titanium end-clamps */}
            <rect x="-11" y="-4.1" width="2.4" height="8.2" rx="0.6" fill="#64748B" />
            <rect x="8.6" y="-4.1" width="2.4" height="8.2" rx="0.6" fill="#64748B" />
          </g>
        </svg>
      );
    case 'splitter':
      return (
        <svg
          className="ts-tool-svg"
          viewBox="0 0 28 28"
          width="24"
          height="24"
          fill="none"
          aria-hidden="true"
        >
          <g transform="translate(14 14) rotate(-45)">
            {/* Translucent cyan optical prism plate */}
            <rect
              x="-10.5"
              y="-3.3"
              width="21"
              height="6.6"
              rx="1.2"
              fill="rgba(34, 211, 238, 0.2)"
              stroke="#22D3EE"
              strokeWidth="1.2"
            />
            {/* Dashed 50:50 beam-splitter slit */}
            <line
              x1="-8.2"
              y1="0"
              x2="8.2"
              y2="0"
              stroke="#ECFEFF"
              strokeWidth="1.7"
              strokeDasharray="3 2.4"
            />
            {/* Hollow precision mount pins */}
            <circle cx="-10.5" cy="0" r="1.7" fill="#0D121D" stroke="#67E8F9" strokeWidth="1.1" />
            <circle cx="10.5" cy="0" r="1.7" fill="#0D121D" stroke="#67E8F9" strokeWidth="1.1" />
          </g>
        </svg>
      );
    case 'barrier_plate':
      return (
        <svg
          className="ts-tool-svg"
          viewBox="0 0 28 28"
          width="24"
          height="24"
          fill="none"
          aria-hidden="true"
        >
          <rect x="8.5" y="4.5" width="11" height="19" fill="rgba(34, 211, 238, 0.14)" />
          <rect x="7.5" y="3.5" width="13" height="2.6" rx="0.8" fill="#334155" stroke="#94A3B8" strokeWidth="0.7" />
          <rect x="7.5" y="21.9" width="13" height="2.6" rx="0.8" fill="#334155" stroke="#94A3B8" strokeWidth="0.7" />
          <rect x="9" y="6.8" width="2.8" height="14.4" rx="1" fill="#F59E0B" />
          <rect x="16.2" y="6.8" width="2.8" height="14.4" rx="1" fill="#22D3EE" />
          <circle cx="14" cy="14" r="1.5" fill="#0D121D" stroke="#F8FAFC" strokeWidth="1" />
        </svg>
      );
    case 'phase_shifter':
      return (
        <svg
          className="ts-tool-svg"
          viewBox="0 0 28 28"
          width="24"
          height="24"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="14"
            cy="14"
            r="9.5"
            stroke="#F43F5E"
            strokeWidth="1.9"
          />
          <path
            d="M9.5 10.5h9M11.8 10.5v7.5M16.2 10.5v6.2c0 .9.5 1.3 1.3 1.3"
            stroke="#FCE7F3"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'energy_shifter':
      return (
        <svg
          className="ts-tool-svg"
          viewBox="0 0 28 28"
          width="24"
          height="24"
          fill="none"
          aria-hidden="true"
        >
          <polygon
            points="14,3.5 24.5,14 14,24.5 3.5,14"
            stroke="#A78BFA"
            strokeWidth="1.9"
          />
          <path
            d="M15 8.5L10.5 15h4l-1.5 4.5L17.5 13h-4L15 8.5z"
            fill="#E9D5FF"
          />
        </svg>
      );
    case 'observer':
      return (
        <svg
          className="ts-tool-svg"
          viewBox="0 0 28 28"
          width="24"
          height="24"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="14" cy="14" r="8.5" stroke="#F59E0B" strokeWidth="2.4" />
          <circle cx="14" cy="14" r="3" fill="#FEF3C7" />
        </svg>
      );
  }
}

export function PaletteBar({
  stage,
  selectedTool,
  selectedPiece = null,
  remainingInventory,
  placedCount,
  isSimulating,
  onSelectTool,
  onToggleSimulate,
  onRotateSelected,
  onRemoveSelected,
}: PaletteBarProps) {
  const availableTools = INVENTORY_ORDER.filter(
    (kind) => (stage.inventory[kind] ?? 0) > 0,
  );
  const withinPar = placedCount <= stage.par;

  const activeToolKind: InventoryKind | null = selectedPiece
    ? pieceKindToInventoryKind(selectedPiece.kind)
    : (selectedTool ?? availableTools[0] ?? null);
  const activeSpec = activeToolKind ? TOOL_META[activeToolKind].spec : null;

  const isEditablePiece = selectedPiece !== null && !selectedPiece.fixed;
  const canRotateSelected =
    isEditablePiece && isRotatablePiece(selectedPiece.kind);
  const isSelectedPhaseShifter =
    selectedPiece !== null && isPhaseShifterPiece(selectedPiece.kind);
  const phaseModeLabel = selectedPiece
    ? getPhaseShifterModeLabel(selectedPiece.kind)
    : null;

  return (
    <section className="ts-palette-bar" aria-label="光学パーツパレットと発射操作">
      <div className="ts-palette-main">
        <div className="ts-tool-list" role="toolbar" aria-label="配置パーツ選択">
          {availableTools.map((kind, idx) => {
            const meta = TOOL_META[kind];
            const remaining = remainingInventory[kind] ?? 0;
            const total = stage.inventory[kind] ?? 0;
            const isSelected = selectedTool === kind;
            const isDepleted = remaining <= 0;

            return (
              <button
                key={kind}
                type="button"
                className={`ts-tool-btn${isSelected ? ' ts-tool-btn--selected' : ''}${
                  isDepleted ? ' ts-tool-btn--empty' : ''
                }`}
                aria-pressed={isSelected}
                aria-label={`${meta.jaLabel}（${meta.enCode}）残り ${remaining} / ${total}`}
                title={`${meta.spec} [${idx + 1}]`}
                onClick={() => onSelectTool(kind)}
              >
                <span className="ts-tool-icon-wrap">
                  <ToolIcon kind={kind} />
                </span>
                <span className="ts-tool-text">
                  <span className="ts-tool-en">{meta.enCode}</span>
                  <span className="ts-tool-ja">{meta.jaLabel}</span>
                </span>
                <span
                  className={`ts-tool-count${isDepleted ? ' ts-tool-count--zero' : ''}`}
                  aria-hidden="true"
                >
                  ×{remaining}
                </span>
              </button>
            );
          })}
        </div>

        <div className="ts-palette-controls">
          <div
            className={`ts-par-meter${
              placedCount > 0 && !withinPar ? ' ts-par-meter--over' : ''
            }`}
            aria-label={`配置数 ${placedCount}、PAR ${stage.par}`}
          >
            <span className="ts-par-meter-label">PIECES / PAR</span>
            <span className="ts-par-meter-value">
              <strong>{placedCount}</strong>
              <span className="ts-par-meter-sep">/</span>
              <span>{stage.par}</span>
            </span>
          </div>

          <button
            type="button"
            className={`ts-fire-btn${isSimulating ? ' ts-fire-btn--running' : ''}`}
            aria-pressed={isSimulating}
            aria-label={isSimulating ? '波動シミュレーションを停止 (Space)' : '波動を発射 (Space)'}
            onClick={onToggleSimulate}
          >
            {isSimulating ? (
              <svg
                className="ts-icon"
                viewBox="0 0 18 18"
                width="16"
                height="16"
                fill="currentColor"
                aria-hidden="true"
              >
                <rect x="4" y="4" width="10" height="10" rx="1.5" />
              </svg>
            ) : (
              <svg
                className="ts-icon"
                viewBox="0 0 18 18"
                width="16"
                height="16"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M5 3.5l10 5.5-10 5.5V3.5z" />
              </svg>
            )}
            <span className="ts-fire-label">{isSimulating ? '停止' : '発射'}</span>
            <kbd className="ts-kbd">Space</kbd>
          </button>
        </div>
      </div>

      {activeSpec ? (
        <div
          className="ts-palette-readout"
          data-testid="palette-spec-readout"
          aria-live="polite"
        >
          <div className="ts-palette-spec-wrap">
            <span
              className={`ts-spec-led${
                isSelectedPhaseShifter ? ' ts-spec-led--phase' : ''
              }`}
              aria-hidden="true"
            />
            <span className="ts-palette-spec-text" title={activeSpec}>
              {activeSpec}
            </span>
            {phaseModeLabel ? (
              <span className="ts-spec-mode-pill" aria-label={`現在のシフト量 ${phaseModeLabel}`}>
                {phaseModeLabel}
              </span>
            ) : null}
          </div>

          {isEditablePiece ? (
            <div className="ts-palette-readout-actions">
              {canRotateSelected && onRotateSelected ? (
                <button
                  type="button"
                  className={`ts-inline-action-btn${
                    isSelectedPhaseShifter ? ' ts-inline-action-btn--phase' : ''
                  }`}
                  onClick={onRotateSelected}
                  aria-label={
                    isSelectedPhaseShifter
                      ? '選択中の位相シフターを切替 (π / π/2)'
                      : '選択中のパーツを回転'
                  }
                  title={
                    isSelectedPhaseShifter
                      ? '位相シフト量を π ⇄ +π/2 で切替'
                      : '選択中のパーツを回転'
                  }
                >
                  {isSelectedPhaseShifter ? (
                    <svg
                      className="ts-icon"
                      viewBox="0 0 18 18"
                      width="13"
                      height="13"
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
                      width="13"
                      height="13"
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
                  <span>{isSelectedPhaseShifter ? '切替 (π / π/2)' : '回転'}</span>
                </button>
              ) : null}

              {onRemoveSelected ? (
                <button
                  type="button"
                  className="ts-inline-action-btn ts-inline-action-btn--danger"
                  onClick={onRemoveSelected}
                  aria-label="選択中のパーツを回収"
                  title="選択中のパーツを回収 (Delete)"
                >
                  <span>回収</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
