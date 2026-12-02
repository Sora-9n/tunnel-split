import { CH01_STAGES } from './ch01';
import { CH02_STAGES } from './ch02';
import { CH03_STAGES } from './ch03';
import { CH04_STAGES } from './ch04';
import { CH05_STAGES } from './ch05';
import { CH06_STAGES } from './ch06';
import type { ChapterId, StageDefinition } from './types';

export { CH01_STAGES } from './ch01';
export { CH02_STAGES } from './ch02';
export { CH03_STAGES } from './ch03';
export { CH04_STAGES } from './ch04';
export { CH05_STAGES } from './ch05';
export { CH06_STAGES } from './ch06';

/**
 * Full 30-stage campaign assembled from modular chapter definitions (CH.01–CH.06).
 */
export const STAGES: readonly StageDefinition[] = [
  ...CH01_STAGES,
  ...CH02_STAGES,
  ...CH03_STAGES,
  ...CH04_STAGES,
  ...CH05_STAGES,
  ...CH06_STAGES,
];

export function getStageById(id: string): StageDefinition | undefined {
  return STAGES.find((stage) => stage.id === id);
}

export function getStagesByChapter(chapterId: ChapterId): readonly StageDefinition[] {
  return STAGES.filter((stage) => stage.chapterId === chapterId);
}
