import type { ChapterMeta } from './types';

/**
 * Full 6-chapter campaign for TUNNEL SPLIT v2 (6 chapters × 5 stages = 30 stages).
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
  {
    id: 'ch4',
    index: 4,
    code: 'CH.04',
    enTitle: 'ENERGY SHIFT & SPECTRUM',
    jaTitle: 'エネルギー遷移＆波長フィルタ',
    description:
      'エネルギーシフター（E1↔E2）で標準障壁を 100% 突破し、L=2 高障壁共鳴・高障壁の減衰反射・異エネルギー非干渉加算を操ります。',
    unlockRule: { prevChapterId: 'ch3', minCleared: 3 },
  },
  {
    id: 'ch5',
    index: 5,
    code: 'CH.05',
    enTitle: 'INTENSITY GATE & OBSERVER',
    jaTitle: '強度ゲート＆量子観測',
    description:
      '高閾値強度ゲートと量子観測器による非干渉化（経路タグ）を使い分け、エネルギー保存と干渉制御の両立を探ります。',
    unlockRule: { prevChapterId: 'ch4', minCleared: 3 },
  },
  {
    id: 'ch6',
    index: 6,
    code: 'CH.06',
    enTitle: 'MASTER OPTICAL BENCH',
    jaTitle: '総合光学ベンチ',
    description:
      'すべての量子ギミック（障壁・共鳴・位相・エネルギー遷移・強度ゲート・量子観測）を統合する最終光学ベンチ 5 連戦です。',
    unlockRule: { prevChapterId: 'ch5', minCleared: 3 },
  },
];
