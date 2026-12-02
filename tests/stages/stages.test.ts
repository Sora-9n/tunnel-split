import { describe, expect, it } from 'vitest';
import {
  cellKey,
  GRID_COLS,
  GRID_ROWS,
  isInBounds,
  solveBoard,
} from '../../src/engine';
import {
  CHAPTERS,
  getStagesByChapter,
  pieceKindToInventoryKind,
  STAGES,
  type ChapterId,
  type InventoryKind,
} from '../../src/stages';

describe('campaign structure (5 chapters, 18 stages)', () => {
  it('defines exactly 5 chapters and 18 stages with [3, 4, 4, 4, 3] distribution', () => {
    expect(CHAPTERS).toHaveLength(5);
    expect(STAGES).toHaveLength(18);

    const expectedCounts: Record<ChapterId, number> = {
      ch1: 3,
      ch2: 4,
      ch3: 4,
      ch4: 4,
      ch5: 3,
    };

    for (const chapter of CHAPTERS) {
      const stages = getStagesByChapter(chapter.id);
      expect(stages).toHaveLength(expectedCounts[chapter.id]);
    }
  });

  it('uses sequential unique stage IDs (01..18) and non-empty Japanese metadata', () => {
    const ids = new Set<string>();
    STAGES.forEach((stage, idx) => {
      const expectedNum = idx + 1;
      const expectedId = String(expectedNum).padStart(2, '0');
      expect(stage.number).toBe(expectedNum);
      expect(stage.id).toBe(expectedId);
      expect(ids.has(stage.id)).toBe(false);
      ids.add(stage.id);

      expect(stage.title.trim().length).toBeGreaterThan(0);
      expect(stage.subtitleEn.trim().length).toBeGreaterThan(0);
      expect(stage.goal.trim().length).toBeGreaterThan(0);
      expect(stage.hint.trim().length).toBeGreaterThan(0);
      expect(stage.featuredGimmicks.length).toBeGreaterThan(0);
      expect(stage.par).toBeGreaterThan(0);
    });
  });
});

describe.each(STAGES)('Stage $id — $title ($chapterId)', (stage) => {
  it('1. is NOT cleared in its initial state (0 placed pieces)', () => {
    const initial = solveBoard(stage.board, []);
    expect(initial.allDetectorsSatisfied).toBe(false);
  });

  it('2. IS cleared by officialSolution without hitting MAX_TICKS truncation', () => {
    const solved = solveBoard(stage.board, stage.officialSolution);
    expect(solved.allDetectorsSatisfied).toBe(true);
    expect(solved.truncatedByMaxTicks).toBe(false);
  });

  it('3. satisfies par and inventory limits (and every piece in officialSolution is essential)', () => {
    expect(stage.officialSolution.length).toBeLessThanOrEqual(stage.par);

    const usedCounts: Partial<Record<InventoryKind, number>> = {};
    for (const piece of stage.officialSolution) {
      const invKind = pieceKindToInventoryKind(piece.kind);
      usedCounts[invKind] = (usedCounts[invKind] ?? 0) + 1;
    }

    for (const [invKind, used] of Object.entries(usedCounts) as [
      InventoryKind,
      number,
    ][]) {
      const allowed = stage.inventory[invKind] ?? 0;
      expect(used).toBeLessThanOrEqual(allowed);
    }

    // Anti-shortcut / minimality check: removing any single piece from officialSolution must fail
    for (let i = 0; i < stage.officialSolution.length; i++) {
      const subset = stage.officialSolution.filter((_, idx) => idx !== i);
      const res = solveBoard(stage.board, subset);
      expect(res.allDetectorsSatisfied).toBe(false);
    }
  });

  it('4. places all fixed cells, fixed pieces, and solution pieces strictly within 11x7 with zero overlaps', () => {
    const cols = stage.board.cols ?? GRID_COLS;
    const rows = stage.board.rows ?? GRID_ROWS;
    expect(cols).toBe(GRID_COLS);
    expect(rows).toBe(GRID_ROWS);

    const occupiedFixed = new Set<string>();
    for (const cell of stage.board.cells) {
      expect(isInBounds(cell.x, cell.y, cols, rows)).toBe(true);
      const key = cellKey(cell.x, cell.y);
      expect(occupiedFixed.has(key)).toBe(false);
      occupiedFixed.add(key);
    }

    for (const fixedPiece of stage.board.fixedPieces ?? []) {
      expect(isInBounds(fixedPiece.x, fixedPiece.y, cols, rows)).toBe(true);
      const key = cellKey(fixedPiece.x, fixedPiece.y);
      expect(occupiedFixed.has(key)).toBe(false);
      occupiedFixed.add(key);
    }

    const occupiedSolution = new Set<string>();
    for (const piece of stage.officialSolution) {
      expect(isInBounds(piece.x, piece.y, cols, rows)).toBe(true);
      const key = cellKey(piece.x, piece.y);
      expect(occupiedFixed.has(key)).toBe(false);
      expect(occupiedSolution.has(key)).toBe(false);
      occupiedSolution.add(key);
    }
  });
});

describe('featured quantum gimmick authenticity across chapters', () => {
  const resonanceStageIds = ['02', '03', '05', '07', '11', '13', '17', '18'];
  const interferenceStageIds = [
    '06',
    '07',
    '08',
    '09',
    '10',
    '11',
    '12',
    '13',
    '15',
    '16',
    '18',
  ];
  const gateStageIds = ['12', '13', '15', '16', '17', '18'];
  const observerStageIds = ['14', '15', '17', '18'];

  it('triggers standing waves on all resonance-featured stages', () => {
    for (const id of resonanceStageIds) {
      const stage = STAGES.find((s) => s.id === id);
      expect(stage).toBeDefined();
      const res = solveBoard(stage!.board, stage!.officialSolution);
      expect(res.standingWaves.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('triggers coherent interference on all interferometer stages', () => {
    for (const id of interferenceStageIds) {
      const stage = STAGES.find((s) => s.id === id);
      expect(stage).toBeDefined();
      const res = solveBoard(stage!.board, stage!.officialSolution);
      expect(res.interferenceEvents.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('opens intensity gates on all intensity-gate stages', () => {
    for (const id of gateStageIds) {
      const stage = STAGES.find((s) => s.id === id);
      expect(stage).toBeDefined();
      const res = solveBoard(stage!.board, stage!.officialSolution);
      expect(res.gateEvents.some((g) => g.opened)).toBe(true);
    }
  });

  it('triggers observer decoherence (non-empty tags reaching detectors) on all observer stages', () => {
    for (const id of observerStageIds) {
      const stage = STAGES.find((s) => s.id === id);
      expect(stage).toBeDefined();
      const res = solveBoard(stage!.board, stage!.officialSolution);
      expect(res.observerEvents.length).toBeGreaterThanOrEqual(1);
      const hasTaggedDetectorHit = Object.values(res.detectors).some((det) =>
        det.hits.some((h) => h.tag !== ''),
      );
      expect(hasTaggedDetectorHit).toBe(true);
    }
  });
});
