import { wallCol, wallRow } from './helpers';
import type { StageDefinition } from './types';

/**
 * CH.05 — GATE & OBSERVER (強度ゲートと量子観測器: Stages 21–25)
 *
 * Progression arc:
 *  21 (Intro, Par 2): Intensity gate (`intensity_gate`, threshold 0.80) blocks a single
 *      25%/50% branch and opens only when constructive interference delivers 100%
 *  22 (Intro, Par 1): Quantum observer (`observer`) tags one arm of a fixed Mach-Zehnder
 *      interferometer to destroy interference and split 50:50 to both detectors
 *  23 (Combination, Par 4): Selective decoherence — keep the first interferometer coherent
 *      to open an 80% intensity gate, then decohere the second interferometer with an observer
 *  24 (Discovery, Par 3): Quantum observer vs E1/E2 energy shifter — observer breaks
 *      interference while preserving E1 for an L=1 high-barrier cavity, while energy_shifter
 *      shifts the second port to E2 for an L=2 high-barrier cavity
 *  25 (Chapter Boss, Par 5): Coherent Mach-Zehnder (100% gate + 0% dark port) feeding a
 *      decohered second interferometer whose E1 output resonates through an L=1 high barrier
 */
export const CH05_STAGES: readonly StageDefinition[] = [
  {
    id: '21',
    number: 21,
    chapterId: 'ch5',
    title: '強度の門',
    subtitleEn: 'INTENSITY GATE',
    goal: '2 経路を強め合う干渉で 100% に合波し、閾値 80% の強度ゲートを開門して D1 へ届けよう。',
    hint: '片腕だけでは強度が足りずゲートに遮断されます。下腕を折り返して合波し、さらに位相を反転させると下向きに 100% が集中します。',
    board: {
      cells: [
        { kind: 'emitter', x: 2, y: 1, dir: 'E' },
        ...wallRow(2, [4, 5, 6]),
        ...wallRow(3, [4, 5, 6]),
        { kind: 'wall', x: 9, y: 4 },
        { kind: 'wall', x: 6, y: 5 },
        { kind: 'wall', x: 8, y: 5 },
        { kind: 'wall', x: 6, y: 6 },
        { kind: 'wall', x: 8, y: 6 },
        { kind: 'intensity_gate', x: 7, y: 5, threshold: 0.8, allowedDirs: ['S'] },
        { kind: 'detector', id: 'D1', x: 7, y: 6, targetIntensity: 0.95 },
      ],
      fixedPieces: [
        { kind: 'splitter_backslash', x: 3, y: 1, fixed: true },
        { kind: 'mirror_backslash', x: 7, y: 1, fixed: true },
        { kind: 'splitter_backslash', x: 7, y: 4, fixed: true },
      ],
    },
    inventory: { mirror: 1, phase_shifter: 1 },
    par: 2,
    officialSolution: [
      { kind: 'mirror_backslash', x: 3, y: 4 },
      { kind: 'phase_pi', x: 5, y: 4 },
    ],
    featuredGimmicks: ['強度ゲート（80%）', 'ハーフミラー', '位相シフター（π）'],
  },
  {
    id: '22',
    number: 22,
    chapterId: 'ch5',
    title: '経路の観測',
    subtitleEn: 'WHICH-PATH OBSERVER',
    goal: '量子観測器で干渉計の打ち消し合いを壊し、D1・D2 へ 50% ずつ分配しよう。',
    hint: '分岐の前に観測器を置いても 2 経路の区別にはならず干渉は残ります。上下どちらかの腕だけに置くと経路が区別され、両ポートへ 50% ずつ届きます。',
    board: {
      cells: [
        { kind: 'emitter', x: 1, y: 1, dir: 'E' },
        ...wallRow(2, [4, 5, 6]),
        ...wallRow(3, [4, 5, 6]),
        { kind: 'detector', id: 'D1', x: 9, y: 4, targetIntensity: 0.45 },
        { kind: 'detector', id: 'D2', x: 7, y: 6, targetIntensity: 0.45 },
      ],
      fixedPieces: [
        { kind: 'splitter_backslash', x: 3, y: 1, fixed: true },
        { kind: 'mirror_backslash', x: 7, y: 1, fixed: true },
        { kind: 'mirror_backslash', x: 3, y: 4, fixed: true },
        { kind: 'splitter_backslash', x: 7, y: 4, fixed: true },
      ],
    },
    inventory: { observer: 1 },
    par: 1,
    officialSolution: [{ kind: 'observer', x: 5, y: 4 }],
    featuredGimmicks: ['量子観測器', '非干渉化（which-path）'],
  },
  {
    id: '23',
    number: 23,
    chapterId: 'ch5',
    title: '選択的デコヒーレンス',
    subtitleEn: 'SELECTIVE DECOHERENCE',
    goal: '前半は干渉を保った 100% で強度ゲートを突破し、後半で観測器による 50:50 分配を行おう。',
    hint: '前半の干渉計に観測器を置くと出力が 50% に落ちて 80% ゲートが開きません。干渉を保ったままゲートを抜けた先で経路を観測しましょう。',
    board: {
      cells: [
        { kind: 'emitter', x: 0, y: 1, dir: 'E' },
        ...wallRow(2, [2, 3]),
        { kind: 'wall', x: 4, y: 4 },
        ...wallCol(5, [0, 1, 2, 4, 5, 6]),
        { kind: 'intensity_gate', x: 5, y: 3, threshold: 0.8, allowedDirs: ['E'] },
        ...wallRow(4, [7, 8]),
        { kind: 'wall', x: 10, y: 3 },
        { kind: 'detector', id: 'D1', x: 10, y: 5, targetIntensity: 0.45 },
        { kind: 'detector', id: 'D2', x: 9, y: 6, targetIntensity: 0.45 },
      ],
      fixedPieces: [
        { kind: 'splitter_backslash', x: 1, y: 1, fixed: true },
        { kind: 'mirror_backslash', x: 4, y: 1, fixed: true },
        { kind: 'splitter_backslash', x: 6, y: 3, fixed: true },
        { kind: 'mirror_backslash', x: 6, y: 5, fixed: true },
        { kind: 'splitter_backslash', x: 9, y: 5, fixed: true },
      ],
    },
    inventory: { mirror: 2, splitter: 1, observer: 1 },
    par: 4,
    officialSolution: [
      { kind: 'mirror_backslash', x: 1, y: 3 },
      { kind: 'splitter_backslash', x: 4, y: 3 },
      { kind: 'mirror_backslash', x: 9, y: 3 },
      { kind: 'observer', x: 7, y: 5 },
    ],
    featuredGimmicks: ['強度ゲート（80%）', '量子観測器', '二段マッハ・ツェンダー'],
  },
  {
    id: '24',
    number: 24,
    chapterId: 'ch5',
    title: '観測とエネルギーの境界',
    subtitleEn: 'TAG VS ENERGY',
    goal: '干渉計の 2 出力を L=1・L=2 の高障壁空洞へそれぞれ 50% ずつ共鳴透過させよう。',
    hint: 'エネルギー変換器でも干渉は壊せますが、E2 になった波は上側の L=1 空洞を共鳴できません。E1 を保ったまま干渉を壊す素子と、L=2 専用に E2 へ変える素子の役割を見極めましょう。',
    board: {
      cells: [
        { kind: 'emitter', x: 0, y: 1, dir: 'E' },
        ...wallRow(2, [2, 3]),
        ...wallCol(6, [0, 1, 2, 4, 6]),
        ...wallCol(8, [0, 1, 2, 4]),
        ...wallCol(9, [4, 6]),
        { kind: 'high_barrier', x: 6, y: 3 },
        { kind: 'high_barrier', x: 8, y: 3 },
        { kind: 'high_barrier', x: 6, y: 5 },
        { kind: 'high_barrier', x: 9, y: 5 },
        { kind: 'detector', id: 'D1', x: 10, y: 3, targetIntensity: 0.45 },
        { kind: 'detector', id: 'D2', x: 10, y: 5, targetIntensity: 0.45 },
      ],
      fixedPieces: [
        { kind: 'splitter_backslash', x: 1, y: 1, fixed: true },
        { kind: 'mirror_backslash', x: 4, y: 1, fixed: true },
        { kind: 'splitter_backslash', x: 4, y: 3, fixed: true },
        { kind: 'mirror_backslash', x: 4, y: 5, fixed: true },
      ],
    },
    inventory: { mirror: 1, observer: 1, energy_shifter: 1 },
    par: 3,
    officialSolution: [
      { kind: 'mirror_backslash', x: 1, y: 3 },
      { kind: 'observer', x: 2, y: 3 },
      { kind: 'energy_shifter', x: 5, y: 5 },
    ],
    featuredGimmicks: ['量子観測器（E1 保存）', 'エネルギー変換器（E1→E2）', 'L=1 / L=2 高障壁共鳴'],
  },
  {
    id: '25',
    number: 25,
    chapterId: 'ch5',
    title: '量子門と観測の聖域',
    subtitleEn: 'QUANTUM GATE SANCTUARY',
    goal: 'ダークポートを 0% に保ちつつ強度ゲートを突破し、観測分配と高障壁共鳴で D1・D2 を同時に満たそう。',
    hint: '左の干渉計で上ポート（DARK1）を打ち消して 100% でゲートを開き、右の干渉計で経路観測による 50:50 分配を行います。下向き出力の高障壁は L=1 の共鳴空洞で突破しましょう。',
    board: {
      cells: [
        { kind: 'emitter', x: 0, y: 3, dir: 'E' },
        ...wallRow(2, [2, 3]),
        { kind: 'dark_detector', id: 'DARK1', x: 4, y: 0, maxIntensity: 0.05 },
        ...wallCol(5, [0, 2, 3, 4, 5, 6]),
        { kind: 'intensity_gate', x: 5, y: 1, threshold: 0.8, allowedDirs: ['E'] },
        { kind: 'wall', x: 9, y: 1 },
        ...wallRow(5, [6, 7, 9, 10]),
        { kind: 'high_barrier', x: 8, y: 5 },
        { kind: 'detector', id: 'D1', x: 10, y: 2, targetIntensity: 0.45 },
        { kind: 'detector', id: 'D2', x: 8, y: 6, targetIntensity: 0.45 },
      ],
      fixedPieces: [
        { kind: 'splitter_slash', x: 1, y: 3, fixed: true },
        { kind: 'mirror_slash', x: 1, y: 1, fixed: true },
        { kind: 'splitter_backslash', x: 6, y: 1, fixed: true },
        { kind: 'mirror_backslash', x: 6, y: 2, fixed: true },
        { kind: 'splitter_backslash', x: 8, y: 2, fixed: true },
      ],
    },
    inventory: { mirror: 2, splitter: 1, observer: 1, barrier_plate: 1 },
    par: 5,
    officialSolution: [
      { kind: 'mirror_slash', x: 4, y: 3 },
      { kind: 'splitter_slash', x: 4, y: 1 },
      { kind: 'mirror_backslash', x: 8, y: 1 },
      { kind: 'observer', x: 7, y: 2 },
      { kind: 'barrier_plate_h', x: 8, y: 3 },
    ],
    featuredGimmicks: [
      '強度ゲート（80%）',
      'ダークポート',
      '量子観測器',
      '二重障壁共鳴（L=1）',
    ],
  },
];
