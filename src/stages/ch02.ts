import { wallCol, wallRow } from './helpers';
import type { StageDefinition } from './types';

/**
 * CH.02 — INTERFERENCE (分岐と干渉: Stages 06–10)
 *
 * Progression arc:
 *  06 (Intro, Par 2): Half mirror 50:50 split + normal mirror routing
 *  07 (Discovery, Par 3): Two 25% attenuated beams through single standard barriers
 *      recombine constructively at a half mirror to restore 50% intensity
 *  08 (Core, Par 3): Symmetric Mach-Zehnder interferometer (100% bright + 0% dark port)
 *  09 (Combination, Par 3): Asymmetric arm lengths synchronized via L=3 vs L=1 double-barrier
 *      resonance (1-tick cavity traversal) into constructive interference
 *  10 (Chapter Boss, Par 5): Cascaded resonant Mach-Zehnder + single-barrier 25% tunneling +
 *      second-stage half-mirror restoration with dual dark ports
 */
export const CH02_STAGES: readonly StageDefinition[] = [
  {
    id: '06',
    number: 6,
    chapterId: 'ch2',
    title: '波動分裂',
    subtitleEn: 'QUANTUM SPLIT',
    goal: 'ハーフミラーで波を 50:50 に分岐し、上下 2 つの検出器を同時に満たそう。',
    hint: 'ハーフミラーは直進 50% と直角反射 50% に波を分けます。下へ分岐した波を通常ミラーで右へ折り返しましょう。',
    board: {
      cells: [
        { kind: 'emitter', x: 1, y: 2, dir: 'E' },
        ...wallCol(7, [0, 1, 3, 4]),
        { kind: 'detector', id: 'D1', x: 9, y: 2, targetIntensity: 0.45 },
        { kind: 'detector', id: 'D2', x: 9, y: 5, targetIntensity: 0.45 },
      ],
    },
    inventory: { splitter: 1, mirror: 1 },
    par: 2,
    officialSolution: [
      { kind: 'splitter_backslash', x: 4, y: 2 },
      { kind: 'mirror_backslash', x: 4, y: 5 },
    ],
    featuredGimmicks: ['ハーフミラー', '通常ミラー'],
  },
  {
    id: '07',
    number: 7,
    chapterId: 'ch2',
    title: '減衰波の復元',
    subtitleEn: 'TUNNELED RESTORATION',
    goal: '標準障壁を透過して 25% に減衰した 2 本の波を合波し、強め合う干渉で 50% まで復元しよう。',
    hint: '検出器は左からのみ入射できます。通常ミラーで 2 本の 25% 減衰波を同じ移動距離で 1 点へ集め、ハーフミラーで位相を揃えて重ね合わせましょう。',
    board: {
      cells: [
        { kind: 'emitter', x: 1, y: 1, dir: 'E' },
        { kind: 'emitter', x: 2, y: 6, dir: 'N', amp: { re: 0, im: 1 } },
        ...wallCol(3, [0, 2]),
        { kind: 'barrier', x: 3, y: 1 },
        ...wallRow(4, [0, 1, 3]),
        { kind: 'barrier', x: 2, y: 4 },
        ...wallRow(2, [2, 4, 5, 9]),
        { kind: 'wall', x: 9, y: 4 },
        { kind: 'wall', x: 10, y: 3 },
        { kind: 'detector', id: 'D1', x: 9, y: 3, targetIntensity: 0.48 },
      ],
    },
    inventory: { mirror: 2, splitter: 1 },
    par: 3,
    officialSolution: [
      { kind: 'mirror_backslash', x: 6, y: 1 },
      { kind: 'mirror_slash', x: 2, y: 3 },
      { kind: 'splitter_backslash', x: 6, y: 3 },
    ],
    featuredGimmicks: ['標準障壁（25% 透過）', 'ハーフミラー', '強め合う干渉'],
  },
  {
    id: '08',
    number: 8,
    chapterId: 'ch2',
    title: 'マッハ・ツェンダー合波',
    subtitleEn: 'MACH-ZEHNDER MERGE',
    goal: '分裂した 2 経路を同じ長さで再合流し、右に 100%・下に 0%（ダークポート）を作ろう。',
    hint: '中央の島を挟んで上下対称の長方形経路をミラー 2 枚で作り、合流点にハーフミラーを配置します。',
    board: {
      cells: [
        { kind: 'emitter', x: 1, y: 1, dir: 'E' },
        ...wallRow(2, [4, 5]),
        ...wallRow(3, [4, 5]),
        { kind: 'wall', x: 8, y: 1 },
        { kind: 'wall', x: 3, y: 6 },
        { kind: 'detector', id: 'D1', x: 9, y: 4, targetIntensity: 0.95 },
        { kind: 'dark_detector', id: 'DARK1', x: 6, y: 6, maxIntensity: 0.05 },
      ],
      fixedPieces: [{ kind: 'splitter_backslash', x: 3, y: 1, fixed: true }],
    },
    inventory: { mirror: 2, splitter: 1 },
    par: 3,
    officialSolution: [
      { kind: 'mirror_backslash', x: 6, y: 1 },
      { kind: 'mirror_backslash', x: 3, y: 4 },
      { kind: 'splitter_backslash', x: 6, y: 4 },
    ],
    featuredGimmicks: ['ハーフミラー', '強め合う干渉', 'ダークポート'],
  },
  {
    id: '09',
    number: 9,
    chapterId: 'ch2',
    title: '共鳴と干渉の同期',
    subtitleEn: 'RESONANT SYNC',
    goal: '長さの異なる 2 経路を共鳴透過で同時到達させ、強め合う干渉で 100% 出力とダークポートを実現しよう。',
    hint: '共鳴透過は空洞の長さにかかわらず 1 tick で通過します。距離が長い上腕には、より広い共鳴空洞（L=3）を使ってみましょう。',
    board: {
      cells: [
        { kind: 'emitter', x: 0, y: 2, dir: 'E' },
        ...wallCol(6, [0, 2, 3, 5, 6]),
        { kind: 'high_barrier', x: 6, y: 1 },
        { kind: 'high_barrier', x: 6, y: 4 },
        { kind: 'detector', id: 'D1', x: 8, y: 6, targetIntensity: 0.95 },
        { kind: 'dark_detector', id: 'DARK1', x: 10, y: 4, maxIntensity: 0.05 },
      ],
      fixedPieces: [
        { kind: 'splitter_slash', x: 1, y: 2, fixed: true },
        { kind: 'mirror_slash', x: 1, y: 1, fixed: true },
        { kind: 'mirror_backslash', x: 8, y: 1, fixed: true },
        { kind: 'mirror_backslash', x: 2, y: 2, fixed: true },
        { kind: 'mirror_backslash', x: 2, y: 4, fixed: true },
      ],
    },
    inventory: { barrier_plate: 2, splitter: 1 },
    par: 3,
    officialSolution: [
      { kind: 'barrier_plate_v', x: 2, y: 1 },
      { kind: 'barrier_plate_v', x: 4, y: 4 },
      { kind: 'splitter_backslash', x: 8, y: 4 },
    ],
    featuredGimmicks: ['二重障壁共鳴（L=1 / L=3）', '強め合う干渉', 'ダークポート'],
  },
  {
    id: '10',
    number: 10,
    chapterId: 'ch2',
    title: '二段干渉ベンチ',
    subtitleEn: 'CASCADED INTERFEROMETER',
    goal: '共鳴干渉計の出力と第 2 光源の 25% 透過波を多段ハーフミラーで再合波し、2 つのダークポートを守りつつ 50% へ復元しよう。',
    hint: '左半分の共鳴マッハ・ツェンダー干渉計を完成させて 100% を中央の標準障壁へ送り、抜けた 25% 波と右側標準障壁の 25% 透過波を第 2 ハーフミラーで合流させます。',
    board: {
      cells: [
        { kind: 'emitter', x: 0, y: 0, dir: 'E' },
        { kind: 'emitter', x: 10, y: 1, dir: 'S' },
        ...wallCol(4, [1, 2, 3]),
        ...wallRow(3, [0, 2, 3]),
        { kind: 'high_barrier', x: 4, y: 0 },
        { kind: 'high_barrier', x: 1, y: 3 },
        ...wallCol(6, [1, 2, 3, 5, 6]),
        { kind: 'barrier', x: 6, y: 4 },
        { kind: 'wall', x: 7, y: 0 },
        { kind: 'wall', x: 8, y: 1 },
        { kind: 'wall', x: 8, y: 3 },
        ...wallCol(9, [1, 2, 3, 5]),
        { kind: 'barrier', x: 9, y: 6 },
        { kind: 'dark_detector', id: 'DARK1', x: 5, y: 6, maxIntensity: 0.05 },
        { kind: 'dark_detector', id: 'DARK2', x: 9, y: 4, maxIntensity: 0.05 },
        { kind: 'detector', id: 'D1', x: 7, y: 1, targetIntensity: 0.48 },
      ],
      fixedPieces: [
        { kind: 'splitter_backslash', x: 1, y: 0, fixed: true },
        { kind: 'mirror_backslash', x: 1, y: 4, fixed: true },
        { kind: 'splitter_backslash', x: 5, y: 4, fixed: true },
        { kind: 'mirror_slash', x: 10, y: 6, fixed: true },
      ],
    },
    inventory: { barrier_plate: 2, mirror: 2, splitter: 1 },
    par: 5,
    officialSolution: [
      { kind: 'barrier_plate_v', x: 2, y: 0 },
      { kind: 'barrier_plate_h', x: 1, y: 1 },
      { kind: 'mirror_backslash', x: 5, y: 0 },
      { kind: 'mirror_backslash', x: 7, y: 6 },
      { kind: 'splitter_slash', x: 7, y: 4 },
    ],
    featuredGimmicks: [
      '二重障壁共鳴',
      '標準障壁（25% 透過）',
      '多段ハーフミラー干渉',
      'ダークポート',
    ],
  },
];
