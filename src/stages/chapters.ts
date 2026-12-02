import type { ChapterMeta } from './types';

export const CHAPTERS: readonly ChapterMeta[] = [
  {
    id: 'ch1',
    index: 1,
    code: 'CH.01',
    enTitle: 'TUNNEL',
    jaTitle: '基本と共鳴',
    description: '通常ミラーの反射と、1マス空間で厚壁を透過する共鳴プレートの基礎を学びます。',
    unlockRule: null,
  },
  {
    id: 'ch2',
    index: 2,
    code: 'CH.02',
    enTitle: 'INTERFERENCE',
    jaTitle: '分岐と干渉',
    description: 'ハーフミラーによる波動分裂と、マッハ・ツェンダー干渉計の強め合い・打ち消し合いを操ります。',
    unlockRule: { prevChapterId: 'ch1', minCleared: 2 },
  },
  {
    id: 'ch3',
    index: 3,
    code: 'CH.03',
    enTitle: 'PHASE',
    jaTitle: '位相シフター',
    description: '通過する波の位相を π 反転させ、明暗ポートの入替や位相パリティを制御します。',
    unlockRule: { prevChapterId: 'ch2', minCleared: 3 },
  },
  {
    id: 'ch4',
    index: 4,
    code: 'CH.04',
    enTitle: 'GATE & OBSERVER',
    jaTitle: '強度ゲートと観測',
    description: '一定強度以上で開く強度ゲートと、干渉を意図的に崩壊させる量子観測器を使い分けます。',
    unlockRule: { prevChapterId: 'ch3', minCleared: 3 },
  },
  {
    id: 'ch5',
    index: 5,
    code: 'CH.05',
    enTitle: 'SYNTHESIS',
    jaTitle: '総合ベンチ',
    description: '全量子ギミックを統合し、干渉・共鳴・位相・観測を組み合わせた高難度ベンチに挑みます。',
    unlockRule: { prevChapterId: 'ch4', minCleared: 3 },
  },
];
