import { CH01_STAGES } from './ch01';
import { CH02_STAGES } from './ch02';
import { CH03_STAGES } from './ch03';
import type { ChapterId, StageDefinition } from './types';

export { CH01_STAGES } from './ch01';
export { CH02_STAGES } from './ch02';
export { CH03_STAGES } from './ch03';

/**
 * Full campaign stage list assembled by chapter modules.
 * Step 2C will append CH04_STAGES, CH05_STAGES, and CH06_STAGES here.
 */
export const STAGES: readonly StageDefinition[] = [
  ...CH01_STAGES,
  ...CH02_STAGES,
  ...CH03_STAGES,
];

export function getStageById(id: string): StageDefinition | undefined {
  return STAGES.find((stage) => stage.id === id);
}

export function getStagesByChapter(chapterId: ChapterId): readonly StageDefinition[] {
  return STAGES.filter((stage) => stage.chapterId === chapterId);
}
