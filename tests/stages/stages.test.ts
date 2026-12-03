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

describe('campaign structure (6 chapters, 30 stages)', () => {
  it('defines 6 chapters × 5 stages = 30 stages with sequential unique IDs and non-empty metadata', () => {
    expect(CHAPTERS).toHaveLength(6);
    expect(STAGES).toHaveLength(CHAPTERS.length * STAGES_PER_CHAPTER);
    expect(STAGES).toHaveLength(30);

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

      // Guard against legacy v1 terminology and outdated 1-tick tunnel warp wording slipping back in
      const textBundle = `${stage.title} ${stage.goal} ${stage.hint} ${stage.featuredGimmicks.join(' ')}`;
      expect(textBundle).not.toContain('トンネル鏡');
      expect(textBundle).not.toContain('1 tick');
      expect(textBundle).not.toContain('時間短縮');
      expect(textBundle).not.toContain('短い時間で抜ける');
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

describe('v2 featured physics authenticity across all 6 chapters (CH.01–CH.06)', () => {
  it('CH.01: triggers single-barrier 25% attenuation & 75% reflection (01, 02, 05) and odd-cavity resonance (03–05)', () => {
    const s01 = getStageById('01')!;
    const r01 = solveBoard(s01.board, s01.officialSolution);
    expect(r01.detectors['D1']?.receivedIntensity).toBeCloseTo(0.25, 6);
    expect(r01.segments.some((seg) => Math.abs(seg.intensity - 0.75) < 1e-4)).toBe(true);

    const s02 = getStageById('02')!;
    const r02 = solveBoard(s02.board, s02.officialSolution);
    expect(Object.values(r02.detectors)).toHaveLength(2);
    expect(
      r02.segments.some(
        (seg) => Math.abs(seg.intensity - 0.375) < 1e-4 || Math.abs(seg.intensity - 0.75) < 1e-4,
      ),
    ).toBe(true);

    const s03 = getStageById('03')!;
    const r03 = solveBoard(s03.board, s03.officialSolution);
    const lengths03 = new Set(r03.standingWaves.map((sw) => sw.cavityLength));
    expect(lengths03.has(1)).toBe(true);
    expect(lengths03.has(3)).toBe(true);

    const s04 = getStageById('04')!;
    const r04 = solveBoard(s04.board, s04.officialSolution);
    expect(r04.standingWaves.length).toBeGreaterThanOrEqual(1);

    const s05 = getStageById('05')!;
    const r05 = solveBoard(s05.board, s05.officialSolution);
    const orientations05 = new Set(r05.standingWaves.map((sw) => sw.orientation));
    expect(orientations05.has('h')).toBe(true);
    expect(orientations05.has('v')).toBe(true);
  });

  it('CH.02: triggers 25%->50% constructive interference restoration (07), dark ports (08–10), and resonant sync (09–10)', () => {
    const s07 = getStageById('07')!;
    const r07 = solveBoard(s07.board, s07.officialSolution);
    expect(r07.interferenceEvents.some((ev) => ev.kind === 'constructive')).toBe(true);
    expect(r07.detectors['D1']?.receivedIntensity).toBeCloseTo(0.5, 6);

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

    for (const id of ['09', '10']) {
      const stage = getStageById(id)!;
      const res = solveBoard(stage.board, stage.officialSolution);
      expect(res.standingWaves.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('CH.03: triggers phase_pi port swap (11), L=2 + phase_half_pi resonance (12, 13, 15), and dark-port control (11, 13–15)', () => {
    const s11 = getStageById('11')!;
    const r11 = solveBoard(s11.board, s11.officialSolution);
    expect(r11.interferenceEvents.some((ev) => ev.kind === 'constructive')).toBe(true);
    expect(r11.interferenceEvents.some((ev) => ev.kind === 'destructive')).toBe(true);

    const s12 = getStageById('12')!;
    const r12 = solveBoard(s12.board, s12.officialSolution);
    expect(r12.standingWaves.some((sw) => sw.cavityLength === 2)).toBe(true);
    const swappedToPi = s12.officialSolution.map((p) =>
      p.kind === 'phase_half_pi' ? { ...p, kind: 'phase_pi' as const } : p,
    );
    const r12WithPi = solveBoard(s12.board, swappedToPi);
    expect(r12WithPi.allDetectorsSatisfied).toBe(false);
    expect(r12WithPi.standingWaves).toHaveLength(0);

    for (const id of ['13', '15']) {
      const stage = getStageById(id)!;
      const res = solveBoard(stage.board, stage.officialSolution);
      expect(res.standingWaves.some((sw) => sw.cavityLength === 2)).toBe(true);
      expect(res.interferenceEvents.length).toBeGreaterThanOrEqual(1);
      const darkDets = Object.values(res.detectors).filter((d) => d.kind === 'dark_detector');
      expect(darkDets.length).toBeGreaterThanOrEqual(1);
      expect(darkDets.every((d) => d.satisfied)).toBe(true);
    }

    const s14 = getStageById('14')!;
    const r14 = solveBoard(s14.board, s14.officialSolution);
    expect(r14.interferenceEvents.length).toBeGreaterThanOrEqual(1);
    const dark14 = Object.values(r14.detectors).filter((d) => d.kind === 'dark_detector');
    expect(dark14.length).toBeGreaterThanOrEqual(1);
    expect(dark14.every((d) => d.satisfied)).toBe(true);
  });

  it('CH.04: triggers E2 100% barrier pass (16), E2 L=2 resonance (17), E2 high_barrier T+R (18), cavity break & step-down (19), and E1+E2 incoherent sum (20)', () => {
    // Stage 16: E2 passes standard barrier at 100%
    const s16 = getStageById('16')!;
    const r16 = solveBoard(s16.board, s16.officialSolution);
    expect(r16.energyShiftEvents.length).toBeGreaterThanOrEqual(1);
    expect(r16.detectors['D1']?.receivedIntensity).toBeCloseTo(1.0, 6);
    expect(r16.detectors['D1']?.hits.some((h) => h.energy === 2)).toBe(true);

    // Stage 17: E2 L=2 resonance + E1 L=1 resonance wavelength separator
    const s17 = getStageById('17')!;
    const r17 = solveBoard(s17.board, s17.officialSolution);
    expect(r17.standingWaves.some((sw) => sw.energy === 2 && sw.cavityLength === 2)).toBe(true);
    expect(r17.standingWaves.some((sw) => sw.energy === 1 && sw.cavityLength === 1)).toBe(true);

    // Stage 18: E2 25% tunnel + 75% reflect off single high_barrier
    const s18 = getStageById('18')!;
    const r18 = solveBoard(s18.board, s18.officialSolution);
    expect(r18.detectors['D1']?.hits.some((h) => h.energy === 2)).toBe(true);
    expect(r18.detectors['D2']?.hits.some((h) => h.energy === 2)).toBe(true);
    expect(r18.detectors['D1']?.receivedIntensity).toBeCloseTo(0.125, 6);
    expect(r18.detectors['D2']?.receivedIntensity).toBeCloseTo(0.1875, 6);

    // Stage 19: breaks E2 L=2 resonance with phase_half_pi + steps down E2->E1 for L=1 resonance
    const s19 = getStageById('19')!;
    const r19Init = solveBoard(s19.board, []);
    expect(r19Init.standingWaves.some((sw) => sw.energy === 2 && sw.cavityLength === 2)).toBe(true);
    const r19 = solveBoard(s19.board, s19.officialSolution);
    expect(r19.energyShiftEvents.some((ev) => ev.fromEnergy === 2 && ev.toEnergy === 1)).toBe(true);
    expect(r19.standingWaves.some((sw) => sw.energy === 1 && sw.cavityLength === 1)).toBe(true);

    // Stage 20: E1 + E2 incoherent sum (both energies arrive at same detector, zero interference)
    const s20 = getStageById('20')!;
    const r20 = solveBoard(s20.board, s20.officialSolution);
    expect(r20.interferenceEvents).toHaveLength(0);
    for (const det of Object.values(r20.detectors)) {
      const energies = new Set(det.hits.map((h) => h.energy));
      expect(energies.has(1)).toBe(true);
      expect(energies.has(2)).toBe(true);
      expect(det.receivedIntensity).toBeCloseTo(0.5, 6);
    }
  });

  it('CH.05: triggers intensity gate block & open (21, 23, 25), observer decoherence (22–25), and observer vs energy_shifter distinction (24)', () => {
    // Stage 21: gate blocks initially and opens on constructive interference
    const s21 = getStageById('21')!;
    const r21Init = solveBoard(s21.board, []);
    expect(r21Init.gateEvents.some((g) => !g.opened)).toBe(true);
    const r21 = solveBoard(s21.board, s21.officialSolution);
    expect(r21.gateEvents.some((g) => g.opened)).toBe(true);

    // Stages 22, 23, 24, 25: observer tags reach detectors
    for (const id of ['22', '23', '24', '25']) {
      const stage = getStageById(id)!;
      const res = solveBoard(stage.board, stage.officialSolution);
      expect(res.observerEvents.length).toBeGreaterThanOrEqual(1);
      const hasTaggedHit = Object.values(res.detectors).some((d) =>
        d.hits.some((h) => h.tag !== ''),
      );
      expect(hasTaggedHit).toBe(true);
    }

    // Stage 23: gate opens before downstream observer decoherence
    const s23 = getStageById('23')!;
    const r23 = solveBoard(s23.board, s23.officialSolution);
    expect(r23.gateEvents.some((g) => g.opened)).toBe(true);

    // Stage 24: replacing observer with energy_shifter fails (E2 cannot pass L=1 high_barrier)
    const s24 = getStageById('24')!;
    const swappedToEnergy = s24.officialSolution.map((p) =>
      p.kind === 'observer' ? { ...p, kind: 'energy_shifter' as const } : p,
    );
    expect(solveBoard(s24.board, swappedToEnergy).allDetectorsSatisfied).toBe(false);

    // Stage 25: boss triggers gate open + observer + resonance + dark port
    const s25 = getStageById('25')!;
    const r25 = solveBoard(s25.board, s25.officialSolution);
    expect(r25.gateEvents.some((g) => g.opened)).toBe(true);
    expect(r25.standingWaves.length).toBeGreaterThanOrEqual(1);
    const dark25 = Object.values(r25.detectors).filter((d) => d.kind === 'dark_detector');
    expect(dark25.length).toBeGreaterThanOrEqual(1);
    expect(dark25.every((d) => d.satisfied)).toBe(true);
  });

  it('CH.06: triggers multi-gimmick master synthesis across Stages 26–30 (Grand Finale fires all v2 mechanics)', () => {
    // Stage 26: L=2 tuning + interference + intensity gate
    const s26 = getStageById('26')!;
    const r26 = solveBoard(s26.board, s26.officialSolution);
    expect(r26.standingWaves.some((sw) => sw.cavityLength === 2)).toBe(true);
    expect(r26.interferenceEvents.some((ev) => ev.kind === 'constructive')).toBe(true);
    expect(r26.gateEvents.some((g) => g.opened)).toBe(true);

    // Stage 27: E1/E2 wavelength separation + horizontal & vertical resonance + dark port
    const s27 = getStageById('27')!;
    const r27 = solveBoard(s27.board, s27.officialSolution);
    expect(r27.energyShiftEvents.length).toBeGreaterThanOrEqual(1);
    const orient27 = new Set(r27.standingWaves.map((sw) => sw.orientation));
    expect(orient27.has('h')).toBe(true);
    expect(orient27.has('v')).toBe(true);

    // Stage 28: observer + intensity gate + phase interference
    const s28 = getStageById('28')!;
    const r28 = solveBoard(s28.board, s28.officialSolution);
    expect(r28.observerEvents.length).toBeGreaterThanOrEqual(1);
    expect(r28.gateEvents.some((g) => g.opened)).toBe(true);
    expect(r28.interferenceEvents.length).toBeGreaterThanOrEqual(1);

    // Stage 29: broken cavity reflection + E2 high_barrier T+R + E1+E2 incoherent mix
    const s29 = getStageById('29')!;
    const r29 = solveBoard(s29.board, s29.officialSolution);
    expect(r29.energyShiftEvents.length).toBeGreaterThanOrEqual(1);
    const hasMixedDetector29 = Object.values(r29.detectors).some((d) => {
      const es = new Set(d.hits.map((h) => h.energy));
      return es.has(1) && es.has(2);
    });
    expect(hasMixedDetector29).toBe(true);

    // Stage 30 (Grand Synthesis): fires ALL core v2 mechanics simultaneously!
    const s30 = getStageById('30')!;
    const r30 = solveBoard(s30.board, s30.officialSolution);
    expect(r30.standingWaves.length).toBeGreaterThanOrEqual(2);
    expect(r30.standingWaves.some((sw) => sw.energy === 1)).toBe(true);
    expect(r30.standingWaves.some((sw) => sw.energy === 2)).toBe(true);
    expect(r30.interferenceEvents.some((ev) => ev.kind === 'constructive')).toBe(true);
    expect(r30.gateEvents.some((g) => g.opened)).toBe(true);
    expect(r30.observerEvents.length).toBeGreaterThanOrEqual(1);
    expect(r30.energyShiftEvents.length).toBeGreaterThanOrEqual(1);
    const dark30 = Object.values(r30.detectors).filter((d) => d.kind === 'dark_detector');
    expect(dark30.length).toBeGreaterThanOrEqual(1);
    expect(dark30.every((d) => d.satisfied)).toBe(true);
  });
});

describe('anti-cheat regression guards (Stages 07, 10, 15)', () => {
  it('Stage 07 blocks 2-direction direct sum into D1 and pre-barrier bypass', () => {
    const s07 = getStageById('07')!;

    // Reported cheat: 2 mirrors feeding 25% from North (J2->J4) + 25% from West (C4->J4) directly into D1
    const twoDirCheese = solveBoard(s07.board, [
      { x: 9, y: 1, kind: 'mirror_backslash' },
      { x: 2, y: 3, kind: 'mirror_slash' },
    ]);
    expect(twoDirCheese.allDetectorsSatisfied).toBe(false);

    // Secondary cheat: routing Emitter 1 around barrier (3,1) via (2,1)->(2,3) at 100%
    const preBarrierBypass = solveBoard(s07.board, [
      { x: 2, y: 1, kind: 'mirror_backslash' },
      { x: 2, y: 3, kind: 'mirror_backslash' },
    ]);
    expect(preBarrierBypass.allDetectorsSatisfied).toBe(false);
  });

  it('Stage 10 blocks right-only resonance shortcut and chute/cavity bypasses', () => {
    const s10 = getStageById('10')!;

    // Reported 2-piece cheat: resonating right barrier directly + mirroring straight into D1
    const rightResonanceCheat = solveBoard(s10.board, [
      { x: 10, y: 5, kind: 'barrier_plate_h' },
      { x: 7, y: 6, kind: 'mirror_backslash' },
    ]);
    expect(rightResonanceCheat.allDetectorsSatisfied).toBe(false);

    // 1-piece right-only mirror (only delivers 25% through barrier (9,6), below 45% target)
    const rightOnlySingle = solveBoard(s10.board, [
      { x: 7, y: 6, kind: 'mirror_backslash' },
    ]);
    expect(rightOnlySingle.allDetectorsSatisfied).toBe(false);

    // Right emitter chute bypasses via row y=1, y=2 or row y=5
    expect(
      solveBoard(s10.board, [
        { x: 10, y: 1, kind: 'mirror_slash' },
        { x: 7, y: 1, kind: 'mirror_backslash' },
      ]).allDetectorsSatisfied,
    ).toBe(false);
    expect(
      solveBoard(s10.board, [
        { x: 10, y: 2, kind: 'mirror_slash' },
        { x: 7, y: 2, kind: 'mirror_backslash' },
      ]).allDetectorsSatisfied,
    ).toBe(false);
    expect(
      solveBoard(s10.board, [
        { x: 10, y: 5, kind: 'mirror_slash' },
        { x: 7, y: 5, kind: 'mirror_backslash' },
      ]).allDetectorsSatisfied,
    ).toBe(false);

    // Left-only L=1 cavity bypass attempt across barrier (6,4)
    expect(
      solveBoard(s10.board, [
        { x: 1, y: 1, kind: 'barrier_plate_h' },
        { x: 4, y: 4, kind: 'barrier_plate_v' },
        { x: 7, y: 4, kind: 'mirror_slash' },
      ]).allDetectorsSatisfied,
    ).toBe(false);
  });

  it('Stage 15 blocks 3-piece 2-direction direct sum into D1 (I7)', () => {
    const s15 = getStageById('15')!;

    // Reported 3-piece cheat: feed 50% from North (I1->I7) + 50% from West (C7->I7) directly into D1
    const twoDirCheese = solveBoard(s15.board, [
      { x: 4, y: 0, kind: 'phase_half_pi' },
      { x: 2, y: 2, kind: 'phase_half_pi' },
      { x: 2, y: 6, kind: 'mirror_backslash' },
    ]);
    expect(twoDirCheese.allDetectorsSatisfied).toBe(false);
  });

  it('Stages 09, 13, 26, and 28 block shortcut / single-arm / phase-skip bypasses under equal-speed resonance', () => {
    // Stage 09: single-arm resonance or wrong splitter orientation fails
    const s09 = getStageById('09')!;
    expect(
      solveBoard(s09.board, [
        { kind: 'barrier_plate_v', x: 2, y: 1 },
        { kind: 'barrier_plate_v', x: 2, y: 4 },
        { kind: 'splitter_slash', x: 8, y: 4 },
      ]).allDetectorsSatisfied,
    ).toBe(false);

    // Stage 13: phase_pi on lower arm or placing second +π/2 on upper arm fails
    const s13 = getStageById('13')!;
    expect(
      solveBoard(s13.board, [
        { kind: 'phase_half_pi', x: 5, y: 1 },
        { kind: 'phase_pi', x: 5, y: 5 },
        { kind: 'splitter_backslash', x: 8, y: 5 },
      ]).allDetectorsSatisfied,
    ).toBe(false);
    expect(
      solveBoard(s13.board, [
        { kind: 'phase_half_pi', x: 5, y: 1 },
        { kind: 'phase_half_pi', x: 8, y: 3 },
        { kind: 'splitter_backslash', x: 8, y: 5 },
      ]).allDetectorsSatisfied,
    ).toBe(false);

    // Stage 26: upper-arm-only 50% beam cannot open 55% gate, and pre-barrier recombine fails
    const s26 = getStageById('26')!;
    expect(
      solveBoard(s26.board, [
        { kind: 'phase_half_pi', x: 5, y: 2 },
        { kind: 'mirror_backslash', x: 8, y: 2 },
      ]).allDetectorsSatisfied,
    ).toBe(false);
    expect(
      solveBoard(s26.board, [
        { kind: 'mirror_backslash', x: 1, y: 3 },
        { kind: 'mirror_slash', x: 3, y: 3 },
        { kind: 'splitter_backslash', x: 3, y: 2 },
        { kind: 'phase_half_pi', x: 5, y: 2 },
      ]).allDetectorsSatisfied,
    ).toBe(false);

    // Stage 28: row-3 shortcut blocked by walls, and mirror cannot substitute for observer
    const s28 = getStageById('28')!;
    expect(
      solveBoard(s28.board, [
        { kind: 'mirror_slash', x: 1, y: 0 },
        { kind: 'phase_half_pi', x: 3, y: 0 },
        { kind: 'mirror_backslash', x: 2, y: 3 },
        { kind: 'splitter_backslash', x: 6, y: 3 },
        { kind: 'observer', x: 9, y: 4 },
      ]).allDetectorsSatisfied,
    ).toBe(false);
    expect(
      solveBoard(s28.board, [
        { kind: 'mirror_slash', x: 1, y: 0 },
        { kind: 'phase_half_pi', x: 3, y: 0 },
        { kind: 'mirror_backslash', x: 2, y: 4 },
        { kind: 'phase_pi', x: 3, y: 4 },
        { kind: 'splitter_backslash', x: 6, y: 3 },
        { kind: 'mirror_slash', x: 9, y: 4 },
      ]).allDetectorsSatisfied,
    ).toBe(false);
  });
});

