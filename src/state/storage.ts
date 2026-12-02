export const STORAGE_KEY = 'tunnel_split_v1_state';

export interface StageProgress {
  readonly cleared: boolean;
  readonly parAchieved: boolean;
  readonly bestPieces: number | null;
}

export interface PersistedPrefs {
  readonly muted: boolean;
  readonly phaseView: boolean;
}

export interface PersistedState {
  readonly version: 1;
  readonly stages: Readonly<Record<string, StageProgress>>;
  readonly prefs: PersistedPrefs;
}

export function createDefaultPersistedState(): PersistedState {
  return {
    version: 1,
    stages: {},
    prefs: {
      muted: false,
      phaseView: false,
    },
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getDefaultStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore SecurityError / restricted storage environments.
  }
  return null;
}

function sanitizeStageProgress(raw: unknown): StageProgress | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  if (typeof raw.cleared !== 'boolean' || typeof raw.parAchieved !== 'boolean') {
    return null;
  }
  let bestPieces: number | null = null;
  if (raw.bestPieces === null || raw.bestPieces === undefined) {
    bestPieces = null;
  } else if (
    typeof raw.bestPieces === 'number' &&
    Number.isFinite(raw.bestPieces) &&
    raw.bestPieces >= 0
  ) {
    bestPieces = Math.floor(raw.bestPieces);
  } else {
    return null;
  }

  return {
    cleared: raw.cleared,
    parAchieved: raw.parAchieved,
    bestPieces,
  };
}

export function loadPersistedState(
  storage?: Pick<Storage, 'getItem'> | null,
): PersistedState {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return createDefaultPersistedState();
  }

  let rawText: string | null = null;
  try {
    rawText = target.getItem(STORAGE_KEY);
  } catch {
    return createDefaultPersistedState();
  }

  if (!rawText) {
    return createDefaultPersistedState();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return createDefaultPersistedState();
  }

  if (!isPlainRecord(parsed) || parsed.version !== 1) {
    return createDefaultPersistedState();
  }

  const sanitizedStages: Record<string, StageProgress> = {};
  if (isPlainRecord(parsed.stages)) {
    for (const [stageId, value] of Object.entries(parsed.stages)) {
      const progress = sanitizeStageProgress(value);
      if (progress) {
        sanitizedStages[stageId] = progress;
      }
    }
  }

  const rawPrefs = isPlainRecord(parsed.prefs) ? parsed.prefs : {};
  const muted = typeof rawPrefs.muted === 'boolean' ? rawPrefs.muted : false;
  const phaseView =
    typeof rawPrefs.phaseView === 'boolean' ? rawPrefs.phaseView : false;

  return {
    version: 1,
    stages: sanitizedStages,
    prefs: {
      muted,
      phaseView,
    },
  };
}

export function savePersistedState(
  state: PersistedState,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return;
  }

  try {
    target.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota exceeded / security / private browsing errors safely.
  }
}

export function recordStageClear(
  state: PersistedState,
  stageId: string,
  piecesUsed: number,
  par: number,
): PersistedState {
  const normalizedPieces = Math.max(0, Math.floor(piecesUsed));
  const previous = state.stages[stageId];
  const bestPieces =
    previous && previous.bestPieces !== null
      ? Math.min(previous.bestPieces, normalizedPieces)
      : normalizedPieces;
  const parAchieved =
    Boolean(previous?.parAchieved) || normalizedPieces <= par;

  return {
    ...state,
    stages: {
      ...state.stages,
      [stageId]: {
        cleared: true,
        parAchieved,
        bestPieces,
      },
    },
  };
}
