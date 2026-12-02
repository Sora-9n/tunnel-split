import { GRID_COLS, GRID_ROWS, MAX_TICKS, TICK_DURATION } from './engine';

export function App() {
  return (
    <main className="phase1-shell">
      <section className="phase1-card">
        <header className="phase1-header">
          <h1 className="phase1-title">TUNNEL SPLIT</h1>
          <span className="phase1-badge">PHASE 1 — ENGINE READY</span>
        </header>
        <div className="phase1-board-preview">
          <span>
            {GRID_COLS}×{GRID_ROWS} Optical Bench · {TICK_DURATION}s/tile · Max{' '}
            {MAX_TICKS} ticks
          </span>
        </div>
      </section>
    </main>
  );
}
