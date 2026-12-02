import { describe, expect, it } from 'vitest';
import { CHAPTERS, STAGES, getStageById, getStagesByChapter } from '../../src/stages';
import {
  STORAGE_KEY,
  canPlaceAt,
  createDefaultPersistedState,
  defaultPieceKindForTool,
  getChapterClearCount,
  getRemainingInventory,
  getTotalProgress,
  isChapterUnlocked,
  isRotatablePiece,
  isStageUnlocked,
  loadPersistedState,
  parseQueryFlags,
  recordStageClear,
  rotatePieceKind,
  savePersistedState,
  type PersistedState,
} from '../../src/state';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('parseQueryFlags', () => {
  it('parses mute and unlock flags individually and combined', () => {
    expect(parseQueryFlags('')).toEqual({ mute: false, unlockAll: false });
    expect(parseQueryFlags('?mute=1')).toEqual({ mute: true, unlockAll: false });
    expect(parseQueryFlags('?mute=true')).toEqual({ mute: true, unlockAll: false });
    expect(parseQueryFlags('?unlock=all')).toEqual({ mute: false, unlockAll: true });
    expect(parseQueryFlags('?unlock=1')).toEqual({ mute: false, unlockAll: true });
    expect(parseQueryFlags('?mute=1&unlock=all')).toEqual({
      mute: true,
      unlockAll: true,
    });
    expect(parseQueryFlags('?mute=0&unlock=none')).toEqual({
      mute: false,
      unlockAll: false,
    });
  });
});

describe('persisted state storage & recordStageClear', () => {
  it('returns default state when storage is null, empty, corrupt, or invalid schema', () => {
    const def = createDefaultPersistedState();
    expect(loadPersistedState(null)).toEqual(def);

    const mem = createMemoryStorage();
    expect(loadPersistedState(mem)).toEqual(def);

    mem.setItem(STORAGE_KEY, '{corrupt json');
    expect(loadPersistedState(mem)).toEqual(def);

    mem.setItem(STORAGE_KEY, JSON.stringify({ version: 2, stages: {} }));
    expect(loadPersistedState(mem)).toEqual(def);

    mem.setItem(STORAGE_KEY, JSON.stringify(['not', 'an', 'object']));
    expect(loadPersistedState(mem)).toEqual(def);

    // Partially corrupt stage entries are safely pruned while valid ones survive
    mem.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        stages: {
          '01': { cleared: true, parAchieved: true, bestPieces: 2 },
          '02': { cleared: 'yes', parAchieved: false, bestPieces: -5 },
        },
        prefs: { muted: true, phaseView: 'invalid' },
      }),
    );
    expect(loadPersistedState(mem)).toEqual({
      version: 1,
      stages: {
        '01': { cleared: true, parAchieved: true, bestPieces: 2 },
      },
      prefs: { muted: true, phaseView: false },
    });
  });

  it('safely ignores throwing storage read/write operations', () => {
    const throwingStorage = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
    };

    expect(loadPersistedState(throwingStorage)).toEqual(
      createDefaultPersistedState(),
    );
    expect(() =>
      savePersistedState(createDefaultPersistedState(), throwingStorage),
    ).not.toThrow();
  });

  it('round-trips persisted state and updates bestPieces and parAchieved monotonically', () => {
    const mem = createMemoryStorage();
    let state = createDefaultPersistedState();

    // First clear above par
    state = recordStageClear(state, '01', 4, 2);
    expect(state.stages['01']).toEqual({
      cleared: true,
      parAchieved: false,
      bestPieces: 4,
    });

    // Second clear achieves par and lowers bestPieces
    state = recordStageClear(state, '01', 2, 2);
    expect(state.stages['01']).toEqual({
      cleared: true,
      parAchieved: true,
      bestPieces: 2,
    });

    // Third clear uses more pieces -> bestPieces and parAchieved remain intact
    state = recordStageClear(state, '01', 5, 2);
    expect(state.stages['01']).toEqual({
      cleared: true,
      parAchieved: true,
      bestPieces: 2,
    });

    savePersistedState(state, mem);
    expect(loadPersistedState(mem)).toEqual(state);
  });
});

describe('chapter & stage unlock logic', () => {
  it('enforces progressive chapter thresholds and supports unlockAll override', () => {
    let state: PersistedState = createDefaultPersistedState();

    // First chapter unlocked by default; all subsequent chapters locked
    expect(isChapterUnlocked(CHAPTERS[0]!.id, state, false)).toBe(true);
    for (let i = 1; i < CHAPTERS.length; i++) {
      expect(isChapterUnlocked(CHAPTERS[i]!.id, state, false)).toBe(false);
    }

    // unlockAll unlocks every chapter and the final stage
    const lastChapter = CHAPTERS[CHAPTERS.length - 1]!;
    const lastStage = STAGES[STAGES.length - 1]!;
    expect(isChapterUnlocked(lastChapter.id, state, true)).toBe(true);
    expect(isStageUnlocked(lastStage, state, false)).toBe(false);
    expect(isStageUnlocked(lastStage, state, true)).toBe(true);

    // Progressively clear each chapter up to its next chapter's minCleared threshold
    let totalCleared = 0;
    let totalPar = 0;

    for (let i = 0; i < CHAPTERS.length - 1; i++) {
      const currentChapter = CHAPTERS[i]!;
      const nextChapter = CHAPTERS[i + 1]!;
      const threshold = nextChapter.unlockRule?.minCleared ?? 0;
      const chapterStages = getStagesByChapter(currentChapter.id);

      for (let k = 0; k < threshold - 1; k++) {
        const s = chapterStages[k]!;
        state = recordStageClear(state, s.id, s.par, s.par);
        totalCleared++;
        totalPar++;
      }
      expect(getChapterClearCount(currentChapter.id, state)).toBe(threshold - 1);
      expect(isChapterUnlocked(nextChapter.id, state, false)).toBe(false);

      // Final required clear unlocks the next chapter (use par + 1 on last chapter transition to test non-par counting)
      const unlockingStage = chapterStages[threshold - 1]!;
      const overPar = i === CHAPTERS.length - 2;
      state = recordStageClear(
        state,
        unlockingStage.id,
        overPar ? unlockingStage.par + 1 : unlockingStage.par,
        unlockingStage.par,
      );
      totalCleared++;
      if (!overPar) {
        totalPar++;
      }

      expect(getChapterClearCount(currentChapter.id, state)).toBe(threshold);
      expect(isChapterUnlocked(nextChapter.id, state, false)).toBe(true);
      const nextFirstStage = getStagesByChapter(nextChapter.id)[0]!;
      expect(isStageUnlocked(nextFirstStage, state, false)).toBe(true);
    }

    const progress = getTotalProgress(state);
    expect(progress).toEqual({
      clearedCount: totalCleared,
      parCount: totalPar,
      totalStages: STAGES.length,
    });
  });
});

describe('pieceHelpers', () => {
  it('maps default tools and rotates rotatable pieces properly', () => {
    expect(defaultPieceKindForTool('mirror')).toBe('mirror_slash');
    expect(defaultPieceKindForTool('splitter')).toBe('splitter_slash');
    expect(defaultPieceKindForTool('barrier_plate')).toBe('barrier_plate_v');
    expect(defaultPieceKindForTool('phase_shifter')).toBe('phase_pi');
    expect(defaultPieceKindForTool('energy_shifter')).toBe('energy_shifter');
    expect(defaultPieceKindForTool('observer')).toBe('observer');

    expect(rotatePieceKind('mirror_slash')).toBe('mirror_backslash');
    expect(rotatePieceKind('mirror_backslash')).toBe('mirror_slash');
    expect(rotatePieceKind('splitter_slash')).toBe('splitter_backslash');
    expect(rotatePieceKind('splitter_backslash')).toBe('splitter_slash');
    expect(rotatePieceKind('barrier_plate_v')).toBe('barrier_plate_h');
    expect(rotatePieceKind('barrier_plate_h')).toBe('barrier_plate_v');
    expect(rotatePieceKind('phase_pi')).toBe('phase_half_pi');
    expect(rotatePieceKind('phase_half_pi')).toBe('phase_pi');
    expect(rotatePieceKind('energy_shifter')).toBeNull();
    expect(rotatePieceKind('observer')).toBeNull();

    expect(isRotatablePiece('mirror_slash')).toBe(true);
    expect(isRotatablePiece('barrier_plate_h')).toBe(true);
    expect(isRotatablePiece('phase_pi')).toBe(true);
    expect(isRotatablePiece('phase_half_pi')).toBe(true);
    expect(isRotatablePiece('energy_shifter')).toBe(false);
    expect(isRotatablePiece('observer')).toBe(false);
  });

  it('computes remaining inventory ignoring fixed pieces and validates placement cells', () => {
    // Stage 08 (Mach-Zehnder) has fixed splitter, emitter, walls, detectors, and { mirror: 2, splitter: 1 }
    const stage08 = getStageById('08')!;
    const fixedPiece = stage08.board.fixedPieces![0]!;
    const emitter = stage08.board.cells.find((c) => c.kind === 'emitter')!;
    const wall = stage08.board.cells.find((c) => c.kind === 'wall')!;
    const detector = stage08.board.cells.find((c) => c.kind === 'detector')!;
    const sol0 = stage08.officialSolution[0]!;
    const sol1 = stage08.officialSolution[1]!;
    const sol2 = stage08.officialSolution[2]!;

    const placed = [
      sol0,
      // Fixed pieces should not consume player inventory
      { ...fixedPiece, fixed: true },
    ];

    const remaining = getRemainingInventory(stage08, placed);
    expect(remaining.mirror).toBe((stage08.inventory.mirror ?? 0) - (sol0.kind.startsWith('mirror') ? 1 : 0));
    expect(remaining.splitter).toBe((stage08.inventory.splitter ?? 0) - (sol0.kind.startsWith('splitter') ? 1 : 0));

    // Out of bounds
    expect(canPlaceAt(stage08, placed, -1, 0)).toBe(false);
    expect(canPlaceAt(stage08, placed, 11, 0)).toBe(false);
    expect(canPlaceAt(stage08, placed, 0, 7)).toBe(false);

    // Emitter, wall, detector, fixed piece occupied
    expect(canPlaceAt(stage08, placed, emitter.x, emitter.y)).toBe(false);
    expect(canPlaceAt(stage08, placed, wall.x, wall.y)).toBe(false);
    expect(canPlaceAt(stage08, placed, detector.x, detector.y)).toBe(false);
    expect(canPlaceAt(stage08, placed, fixedPiece.x, fixedPiece.y)).toBe(false);

    // Player placed piece occupied unless ignored (e.g. during drag move)
    expect(canPlaceAt(stage08, placed, sol0.x, sol0.y)).toBe(false);
    expect(canPlaceAt(stage08, placed, sol0.x, sol0.y, { x: sol0.x, y: sol0.y })).toBe(true);

    // Open tiles (other solution positions) are placeable
    expect(canPlaceAt(stage08, placed, sol1.x, sol1.y)).toBe(true);
    expect(canPlaceAt(stage08, placed, sol2.x, sol2.y)).toBe(true);
  });
});
