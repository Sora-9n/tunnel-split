import type { InventoryKind, StageDefinition } from '../stages';
import { INVENTORY_ORDER, TOOL_META } from '../state';

export interface PaletteBarProps {
  readonly stage: StageDefinition;
  readonly selectedTool: InventoryKind | null;
  readonly remainingInventory: Readonly<Record<InventoryKind, number>>;
  readonly placedCount: number;
  readonly isSimulating: boolean;
  readonly onSelectTool: (tool: InventoryKind) => void;
  readonly onToggleSimulate: () => void;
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
          <line
            x1="6"
            y1="22"
            x2="22"
            y2="6"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <line
            x1="8.5"
            y1="22"
            x2="22"
            y2="8.5"
            stroke="#B8BDC9"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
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
          <line
            x1="6"
            y1="22"
            x2="22"
            y2="6"
            stroke="#1B49C4"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeDasharray="3.5 3"
          />
          <circle cx="14" cy="14" r="2.2" fill="#1B49C4" />
        </svg>
      );
    case 'resonance':
      return (
        <svg
          className="ts-tool-svg"
          viewBox="0 0 28 28"
          width="24"
          height="24"
          fill="none"
          aria-hidden="true"
        >
          <line
            x1="14"
            y1="4"
            x2="14"
            y2="24"
            stroke="#C8432B"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M8.5 8v12M19.5 8v12"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeDasharray="2 2.5"
          />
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
            stroke="#1B49C4"
            strokeWidth="2"
          />
          <path
            d="M9.5 10.5h9M11.8 10.5v7.5M16.2 10.5v6.2c0 .9.5 1.3 1.3 1.3"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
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
          <path
            d="M3.5 14s4.2-6.5 10.5-6.5S24.5 14 24.5 14s-4.2 6.5-10.5 6.5S3.5 14 3.5 14z"
            stroke="#C8432B"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <circle cx="14" cy="14" r="3.2" fill="currentColor" />
        </svg>
      );
  }
}

export function PaletteBar({
  stage,
  selectedTool,
  remainingInventory,
  placedCount,
  isSimulating,
  onSelectTool,
  onToggleSimulate,
}: PaletteBarProps) {
  const availableTools = INVENTORY_ORDER.filter(
    (kind) => (stage.inventory[kind] ?? 0) > 0,
  );
  const withinPar = placedCount <= stage.par;

  return (
    <section className="ts-palette-bar" aria-label="光学パーツパレットと発射操作">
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
              title={`${meta.jaLabel}: ${meta.shortDesc} [${idx + 1}]`}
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
    </section>
  );
}
