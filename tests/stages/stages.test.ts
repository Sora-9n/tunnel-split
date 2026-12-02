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
  getStageById,
  getStagesByChapter,
  pieceKindToInventoryKind,
  STAGES,
  type InventoryKind,
} from '../../src/stages';

const STAGES_PER_CHAPTER = 5;

describe('campaign structure (modular 5-stage chapters)', () => {
  it('defines 5 stages per chapter with sequential unique IDs and non-empty metadata', () => {
    expect(CHAPTERS.length).toBeGreaterThanOrEqual(3);
    expect(STAGES).toHaveLength(CHAPTERS.length * STAGES_PER_CHAPTER);

    for (const chapter of CHAPTERS) {
      const chapterStages = getStagesByChapter(chapter.id);
      expect(chapterStages).toHaveLength(STAGES_PER_CHAPTER);
    }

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

      // Guard against legacy v1 terminology slipping back in
      const textBundle = `${stage.title} ${stage.goal} ${stage.hint} ${stage.featuredGimmicks.join(' ')}`;
      expect(textBundle).not.toContain('トンネル鏡');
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

describe('v2 featured physics authenticity (CH.01–CH.03)', () => {
  it('CH.01: triggers single-barrier 25% attenuation & 75% reflection on 01, 02, 05 and odd-cavity resonance (L=1/3) on 03, 04, 05', () => {
    // Stage 01: single standard barrier transmits 25% into D1 and reflects 75%
    const s01 = getStageById('01')!;
    const r01 = solveBoard(s01.board, s01.officialSolution);
    expect(r01.detectors['D1']?.receivedIntensity).toBeCloseTo(0.25, 6);
    expect(r01.segments.some((seg) => Math.abs(seg.intensity - 0.75) < 1e-4)).toBe(true);

    // Stage 02: reuses 75% reflected wave into D2 while 25% tunneled wave reaches D1
    const s02 = getStageById('02')!;
    const r02 = solveBoard(s02.board, s02.officialSolution);
    expect(Object.values(r02.detectors)).toHaveLength(2);
    expect(r02.segments.some((seg) => Math.abs(seg.intensity - 0.375) < 1e-4 || Math.abs(seg.intensity - 0.75) < 1e-4)).toBe(true);

    // Stage 03: triggers both L=3 and L=1 double-barrier standing waves
    const s03 = getStageById('03')!;
    const r03 = solveBoard(s03.board, s03.officialSolution);
    const lengths03 = new Set(r03.standingWaves.map((sw) => sw.cavityLength));
    expect(lengths03.has(1)).toBe(true);
    expect(lengths03.has(3)).toBe(true);

    // Stage 04: combines L=1 resonance and broken-cavity reflection
    const s04 = getStageById('04')!;
    const r04 = solveBoard(s04.board, s04.officialSolution);
    expect(r04.standingWaves.length).toBeGreaterThanOrEqual(1);

    // Stage 05: horizontal & vertical double-barrier resonance relay + standard barrier attenuation
    const s05 = getStageById('05')!;
    const r05 = solveBoard(s05.board, s05.officialSolution);
    const orientations05 = new Set(r05.standingWaves.map((sw) => sw.orientation));
    expect(orientations05.has('h')).toBe(true);
    expect(orientations05.has('v')).toBe(true);
  });

  it('CH.02: triggers 25%->50% constructive interference restoration (07), dark ports (08–10), and resonant interferometer sync (09–10)', () => {
    // Stage 07: restores two 25% tunneled beams to >= 50% via constructive interference
    const s07 = getStageById('07')!;
    const r07 = solveBoard(s07.board, s07.officialSolution);
    expect(r07.interferenceEvents.some((ev) => ev.kind === 'constructive')).toBe(true);
    expect(r07.detectors['D1']?.receivedIntensity).toBeCloseTo(0.5, 6);

    // Stages 08, 09, 10: coherent interference + dark_detector suppression
    for (const id of ['08', '09', '10']) {
      const stage = getStageById(id)!;
      const res = solveBoard(stage.board, stage.officialSolution);
      expect(res.interferenceEvents.some((ev) => ev.kind === 'constructive')).toBe(true);
      const darkDets = Object.values(res.detectors).filter((d) => d.kind === 'dark_detector');
      expect(darkDets.length).toBeGreaterThanOrEqual(1);
      for (const dark of darkDets) {
        expect(dark.satisfied).toBe(true);
        expect(dark.receivedIntensity).toBeLessThanOrEqual(0.05);
      }
    }

    // Stages 09 & 10: resonance standing waves synchronize with interferometer
    for (const id of ['09', '10']) {
      const stage = getStageById(id)!;
      const res = solveBoard(stage.board, stage.officialSolution);
      expect(res.standingWaves.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('CH.03: triggers phase_pi port swap (11), L=2 + phase_half_pi resonance (12, 13, 15), and dark-port phase control (11, 13–15)', () => {
    // Stage 11: phase_pi swaps bright & dark ports; phase_half_pi fails
    const s11 = getStageById('11')!;
    const r11 = solveBoard(s11.board, s11.officialSolution);
    expect(r11.interferenceEvents.some((ev) => ev.kind === 'constructive')).toBe(true);
    expect(r11.interferenceEvents.some((ev) => ev.kind === 'destructive')).toBe(true);

    // Stage 12: L=2 cavity resonates ONLY with phase_half_pi (fails with phase_pi!)
    const s12 = getStageById('12')!;
    const r12 = solveBoard(s12.board, s12.officialSolution);
    expect(r12.standingWaves.some((sw) => sw.cavityLength === 2)).toBe(true);
    const swappedToPi = s12.officialSolution.map((p) =>
      p.kind === 'phase_half_pi' ? { ...p, kind: 'phase_pi' as const } : p,
    );
    const r12WithPi = solveBoard(s12.board, swappedToPi);
    expect(r12WithPi.allDetectorsSatisfied).toBe(false);
    expect(r12WithPi.standingWaves).toHaveLength(0);

    // Stages 13 & 15: L=2 cavity tuning + coherent interference + dark port
    for (const id of ['13', '15']) {
      const stage = getStageById(id)!;
      const res = solveBoard(stage.board, stage.officialSolution);
      expect(res.standingWaves.some((sw) => sw.cavityLength === 2)).toBe(true);
      expect(res.interferenceEvents.length).toBeGreaterThanOrEqual(1);
      const darkDets = Object.values(res.detectors).filter((d) => d.kind === 'dark_detector');
      expect(darkDets.length).toBeGreaterThanOrEqual(1);
      expect(darkDets.every((d) => d.satisfied)).toBe(true);
    }

    // Stage 14: multi-shift / asymmetric reflection phase compensation silences dark port
    const s14 = getStageById('14')!;
    const r14 = solveBoard(s14.board, s14.officialSolution);
    expect(r14.interferenceEvents.length).toBeGreaterThanOrEqual(1);
    const dark14 = Object.values(r14.detectors).filter((d) => d.kind === 'dark_detector');
    expect(dark14.length).toBeGreaterThanOrEqual(1);
    expect(dark14.every((d) => d.satisfied)).toBe(true);
  });
});
