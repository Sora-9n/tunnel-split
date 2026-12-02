import { describe, expect, it } from 'vitest';
import { STAGES, getStageById } from '../../src/stages';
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

    expect(isChapterUnlocked('ch1', state, false)).toBe(true);
    expect(isChapterUnlocked('ch2', state, false)).toBe(false);
    expect(isChapterUnlocked('ch3', state, false)).toBe(false);
    expect(isChapterUnlocked('ch4', state, false)).toBe(false);
    expect(isChapterUnlocked('ch5', state, false)).toBe(false);

    // unlockAll unlocks every chapter and stage
    expect(isChapterUnlocked('ch5', state, true)).toBe(true);
    const stage18 = getStageById('18')!;
    expect(isStageUnlocked(stage18, state, false)).toBe(false);
    expect(isStageUnlocked(stage18, state, true)).toBe(true);

    // Clearing 1 stage in Ch.1 is not enough for Ch.2 (needs 2)
    state = recordStageClear(state, '01', 2, 2);
    expect(getChapterClearCount('ch1', state)).toBe(1);
    expect(isChapterUnlocked('ch2', state, false)).toBe(false);

    // Clearing 2 stages in Ch.1 unlocks Ch.2
    state = recordStageClear(state, '02', 1, 1);
    expect(getChapterClearCount('ch1', state)).toBe(2);
    expect(isChapterUnlocked('ch2', state, false)).toBe(true);
    expect(isStageUnlocked(getStageById('04')!, state, false)).toBe(true);

    // Clearing 2 stages in Ch.2 is not enough for Ch.3 (needs 3)
    state = recordStageClear(state, '04', 2, 2);
    state = recordStageClear(state, '05', 4, 4);
    expect(isChapterUnlocked('ch3', state, false)).toBe(false);

    // Clearing 3 stages in Ch.2 unlocks Ch.3
    state = recordStageClear(state, '06', 3, 3);
    expect(isChapterUnlocked('ch3', state, false)).toBe(true);

    // Clearing 3 stages in Ch.3 unlocks Ch.4
    state = recordStageClear(state, '08', 1, 1);
    state = recordStageClear(state, '09', 3, 3);
    state = recordStageClear(state, '10', 5, 4);
    expect(isChapterUnlocked('ch4', state, false)).toBe(true);

    // Clearing 3 stages in Ch.4 unlocks Ch.5
    state = recordStageClear(state, '12', 3, 3);
    state = recordStageClear(state, '13', 2, 2);
    state = recordStageClear(state, '14', 1, 1);
    expect(isChapterUnlocked('ch5', state, false)).toBe(true);

    const progress = getTotalProgress(state);
    expect(progress).toEqual({
      clearedCount: 11,
      parCount: 10,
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
    const stage06 = getStageById('06')!;
    const placed = [
      { kind: 'mirror_backslash' as const, x: 6, y: 1 },
      { kind: 'splitter_backslash' as const, x: 6, y: 4 },
      // Fixed pieces should not consume player inventory
      { kind: 'splitter_backslash' as const, x: 3, y: 1, fixed: true },
    ];

    const remaining = getRemainingInventory(stage06, placed);
    expect(remaining).toEqual({
      mirror: 1,
      splitter: 0,
      barrier_plate: 0,
      phase_shifter: 0,
      energy_shifter: 0,
      observer: 0,
    });

    // Out of bounds
    expect(canPlaceAt(stage06, placed, -1, 0)).toBe(false);
    expect(canPlaceAt(stage06, placed, 11, 0)).toBe(false);
    expect(canPlaceAt(stage06, placed, 0, 7)).toBe(false);

    // Emitter, wall, detector, fixed piece occupied
    expect(canPlaceAt(stage06, placed, 1, 1)).toBe(false); // emitter
    expect(canPlaceAt(stage06, placed, 4, 2)).toBe(false); // wall
    expect(canPlaceAt(stage06, placed, 9, 4)).toBe(false); // detector
    expect(canPlaceAt(stage06, placed, 3, 1)).toBe(false); // fixed splitter

    // Player placed piece occupied unless ignored (e.g. during drag move)
    expect(canPlaceAt(stage06, placed, 6, 1)).toBe(false);
    expect(canPlaceAt(stage06, placed, 6, 1, { x: 6, y: 1 })).toBe(true);

    // Open tile is placeable
    expect(canPlaceAt(stage06, placed, 3, 4)).toBe(true);
  });
});
