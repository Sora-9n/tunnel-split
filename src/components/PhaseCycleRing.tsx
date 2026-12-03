export interface PhaseCycleRingProps {
  /** Slightly intensifies instrument framing when Phase View is active. */
  readonly phaseViewActive?: boolean;
}

const PHASE_NODES = [
  {
    id: '0',
    label: '0',
    color: '#22D3EE',
    cx: 76,
    cy: 50,
    lx: 90,
    ly: 50,
  },
  {
    id: 'half-pi',
    label: 'π/2',
    color: '#34D399',
    cx: 50,
    cy: 24,
    lx: 50,
    ly: 10,
  },
  {
    id: 'pi',
    label: 'π',
    color: '#F43F5E',
    cx: 24,
    cy: 50,
    lx: 10,
    ly: 50,
  },
  {
    id: 'three-half-pi',
    label: '3π/2',
    color: '#A78BFA',
    cx: 50,
    cy: 76,
    lx: 50,
    ly: 91,
  },
] as const;

export function PhaseCycleRing({ phaseViewActive = false }: PhaseCycleRingProps) {
  return (
    <aside
      className={`ts-phase-ring${phaseViewActive ? ' ts-phase-ring--active' : ''}`}
      data-testid="phase-cycle-ring"
      aria-label="位相サイクルリング: 0 (シアン) → π/2 (エメラルド) → π (コーラル) → 3π/2 (バイオレット)、対向ペアは Δφ=π で打消し"
      title="位相サイクル (0 → π/2 → π → 3π/2) · 対向ペア Δφ=π で打消し"
    >
      <span className="ts-phase-ring-caption">PHASE</span>

      <svg
        className="ts-phase-ring-svg"
        viewBox="0 0 100 100"
        role="img"
        aria-hidden="true"
        fill="none"
      >
        {/* Opposite-pair Δφ=π destructive cancellation diameters */}
        <line
          x1="28"
          y1="50"
          x2="72"
          y2="50"
          stroke="rgba(148, 163, 184, 0.34)"
          strokeWidth="0.95"
          strokeDasharray="2.5 2.5"
        />
        <line
          x1="50"
          y1="28"
          x2="50"
          y2="72"
          stroke="rgba(148, 163, 184, 0.34)"
          strokeWidth="0.95"
          strokeDasharray="2.5 2.5"
        />

        {/* Subtle center reticle */}
        <circle cx="50" cy="50" r="1.5" fill="rgba(148, 163, 184, 0.52)" />

        {/* Ultra-thin precision slate ring */}
        <circle
          cx="50"
          cy="50"
          r="26"
          stroke="rgba(148, 163, 184, 0.28)"
          strokeWidth="1.15"
        />

        {/* CCW +π/2 directional curved arcs */}
        <path
          d="M 74.7 42.0 A 26 26 0 0 0 58.9 25.6"
          stroke="#22D3EE"
          strokeOpacity="0.82"
          strokeWidth="1.35"
          strokeLinecap="round"
        />
        <path
          d="M 63.6 25.0 L 58.9 25.6 L 62.1 29.1"
          stroke="#34D399"
          strokeOpacity="0.95"
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Subtle directional continuation arcs on remaining quadrants */}
        <path
          d="M 41.1 25.6 A 26 26 0 0 0 25.3 42.0"
          stroke="#34D399"
          strokeOpacity="0.32"
          strokeWidth="1.05"
          strokeLinecap="round"
        />
        <path
          d="M 25.3 58.0 A 26 26 0 0 0 41.1 74.4"
          stroke="#F43F5E"
          strokeOpacity="0.32"
          strokeWidth="1.05"
          strokeLinecap="round"
        />
        <path
          d="M 58.9 74.4 A 26 26 0 0 0 74.7 58.0"
          stroke="#A78BFA"
          strokeOpacity="0.32"
          strokeWidth="1.05"
          strokeLinecap="round"
        />

        {/* 4 glowing neon phase nodes + monospace labels */}
        {PHASE_NODES.map((node) => (
          <g key={node.id}>
            <circle cx={node.cx} cy={node.cy} r="6.4" fill={node.color} fillOpacity="0.2" />
            <circle cx={node.cx} cy={node.cy} r="3.6" fill={node.color} />
            <circle cx={node.cx} cy={node.cy} r="1.25" fill="#FFFFFF" fillOpacity="0.86" />
            <text
              x={node.lx}
              y={node.ly}
              fill={node.color}
              fontSize="8.8"
              fontWeight="700"
              fontFamily="ui-monospace, SFMono-Regular, JetBrains Mono, Menlo, monospace"
              textAnchor="middle"
              dominantBaseline="central"
            >
              {node.label}
            </text>
          </g>
        ))}
      </svg>

      <div className="ts-phase-ring-meta">
        <span className="ts-phase-ring-tag">↺ +π/2</span>
        <span className="ts-phase-ring-sep" aria-hidden="true">
          ·
        </span>
        <span className="ts-phase-ring-tag">↔ Δφ=π</span>
      </div>
    </aside>
  );
}
