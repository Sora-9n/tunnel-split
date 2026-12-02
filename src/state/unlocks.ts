import {
  CHAPTERS,
  STAGES,
  getStagesByChapter,
  type ChapterId,
  type StageDefinition,
} from '../stages';
import type { PersistedState } from './storage';

export function getChapterClearCount(
  chapterId: ChapterId,
  state: PersistedState,
): number {
  const chapterStages = getStagesByChapter(chapterId);
  let cleared = 0;
  for (const stage of chapterStages) {
    if (state.stages[stage.id]?.cleared) {
      cleared += 1;
    }
  }
  return cleared;
}

export function isChapterUnlocked(
  chapterId: ChapterId,
  state: PersistedState,
  unlockAll: boolean,
): boolean {
  if (unlockAll) {
    return true;
  }
  const chapter = CHAPTERS.find((item) => item.id === chapterId);
  if (!chapter) {
    return false;
  }
  if (chapter.unlockRule === null) {
    return true;
  }
  const prevCleared = getChapterClearCount(chapter.unlockRule.prevChapterId, state);
  return prevCleared >= chapter.unlockRule.minCleared;
}

export function isStageUnlocked(
  stage: StageDefinition,
  state: PersistedState,
  unlockAll: boolean,
): boolean {
  return isChapterUnlocked(stage.chapterId, state, unlockAll);
}

export function getTotalProgress(state: PersistedState): {
  clearedCount: number;
  parCount: number;
  totalStages: number;
} {
  let clearedCount = 0;
  let parCount = 0;

  for (const stage of STAGES) {
    const progress = state.stages[stage.id];
    if (progress?.cleared) {
      clearedCount += 1;
    }
    if (progress?.parAchieved) {
      parCount += 1;
    }
  }

  return {
    clearedCount,
    parCount,
    totalStages: STAGES.length,
  };
}
