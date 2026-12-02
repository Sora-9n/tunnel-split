import type { ChapterMeta } from './types';

/**
 * Campaign chapters for TUNNEL SPLIT v2.
 * Step 2B implements CH.01–CH.03 (15 stages); Step 2C will append CH.04–CH.06 (30 stages total).
 */
export const CHAPTERS: readonly ChapterMeta[] = [
  {
    id: 'ch1',
    index: 1,
    code: 'CH.01',
    enTitle: 'REFLECTION & TUNNELING',
    jaTitle: '反射・減衰トンネル＆共鳴',
    description:
      '通常ミラーの反射、標準障壁の 25% 減衰トンネル＆ 75% 反射、高障壁を突破する二重障壁の奇数マス共鳴（L=1 / L=3）を学びます。',
    unlockRule: null,
  },
  {
    id: 'ch2',
    index: 2,
    code: 'CH.02',
    enTitle: 'HALF MIRROR & INTERFERENCE',
    jaTitle: 'ハーフミラー＆波動干渉',
    description:
      'ハーフミラー（50:50 HM）の分岐・合波、減衰波の強め合う干渉復元、ダークポート制御、共鳴との到達同期を操ります。',
    unlockRule: { prevChapterId: 'ch1', minCleared: 3 },
  },
  {
    id: 'ch3',
    index: 3,
    code: 'CH.03',
    enTitle: 'PHASE & CAVITY TUNING',
    jaTitle: '位相操作＆空洞チューニング',
    description:
      '位相シフター（π / +π/2）で明暗ポートを入れ替え、2マス空洞（L=2）を +π/2 で共鳴チューニングする位相パズルに挑みます。',
    unlockRule: { prevChapterId: 'ch2', minCleared: 3 },
  },
];
