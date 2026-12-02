import { afterEach, describe, expect, it, vi } from 'vitest';
import { isQueryMuted, SoundEngine } from '../../src/audio';
import { solveBoard } from '../../src/engine/solver';
import type { BoardConfig, PlacedPiece, SolveResult } from '../../src/engine/types';

interface MockAudioParam {
  value: number;
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  setTargetAtTime: ReturnType<typeof vi.fn>;
  cancelScheduledValues: ReturnType<typeof vi.fn>;
}

function createMockAudioParam(initialValue = 0): MockAudioParam {
  const param: MockAudioParam = {
    value: initialValue,
    setValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    linearRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    exponentialRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    setTargetAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    cancelScheduledValues: vi.fn(),
  };
  return param;
}

class MockAudioContext {
  public static instances: MockAudioContext[] = [];

  public state: AudioContextState = 'running';
  public currentTime = 1.0;
  public sampleRate = 44100;
  public destination = { kind: 'destination' };

  public readonly gainNodes: Array<{
    gain: MockAudioParam;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  public readonly oscillators: Array<{
    type: OscillatorType;
    frequency: MockAudioParam;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
  }> = [];
  public readonly bufferSources: Array<{
    buffer: unknown;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
  }> = [];
  public readonly compressors: Array<{
    threshold: MockAudioParam;
    knee: MockAudioParam;
    ratio: MockAudioParam;
    attack: MockAudioParam;
    release: MockAudioParam;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  public readonly resume = vi.fn(async () => {
    this.state = 'running';
  });
  public readonly close = vi.fn(async () => {
    this.state = 'closed';
  });

  constructor() {
    MockAudioContext.instances.push(this);
  }

  public createGain() {
    const node = {
      gain: createMockAudioParam(1),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    this.gainNodes.push(node);
    return node;
  }

  public createDynamicsCompressor() {
    const node = {
      threshold: createMockAudioParam(-24),
      knee: createMockAudioParam(30),
      ratio: createMockAudioParam(12),
      attack: createMockAudioParam(0.003),
      release: createMockAudioParam(0.25),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    this.compressors.push(node);
    return node;
  }

  public createOscillator() {
    const node = {
      type: 'sine' as OscillatorType,
      frequency: createMockAudioParam(440),
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null as (() => void) | null,
    };
    this.oscillators.push(node);
    return node;
  }

  public createBiquadFilter() {
    return {
      type: 'lowpass' as BiquadFilterType,
      frequency: createMockAudioParam(1000),
      Q: createMockAudioParam(1),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
  }

  public createBuffer(_channels: number, length: number, _sampleRate: number) {
    const data = new Float32Array(length);
    return {
      length,
      getChannelData: () => data,
    };
  }

  public createBufferSource() {
    const node = {
      buffer: null as unknown,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null as (() => void) | null,
    };
    this.bufferSources.push(node);
    return node;
  }
}

const originalAudioContext = (globalThis as Record<string, unknown>).AudioContext;

afterEach(() => {
  MockAudioContext.instances = [];
  if (originalAudioContext === undefined) {
    delete (globalThis as Record<string, unknown>).AudioContext;
  } else {
    (globalThis as Record<string, unknown>).AudioContext = originalAudioContext;
  }
  vi.restoreAllMocks();
});

describe('SoundEngine', () => {
  describe('query mute parsing', () => {
    it('detects ?mute=1 cleanly and ignores other values', () => {
      expect(isQueryMuted('?mute=1')).toBe(true);
      expect(isQueryMuted('?stage=3&mute=1&debug=true')).toBe(true);
      expect(isQueryMuted('?mute=0')).toBe(false);
      expect(isQueryMuted('?stage=3')).toBe(false);
      expect(isQueryMuted('')).toBe(false);
    });
  });

  describe('forceMuted behavior (?mute=1)', () => {
    it('stays muted even if setUserMuted(false) is called and never throws in Node', () => {
      const engine = new SoundEngine({ forceMuted: true, initialMuted: false });
      expect(engine.isForceMuted()).toBe(true);
      expect(engine.isMuted()).toBe(true);

      engine.setUserMuted(false);
      expect(engine.isForceMuted()).toBe(true);
      expect(engine.isMuted()).toBe(true);

      expect(() => {
        engine.unlock();
        engine.playPlace();
        engine.playRotate();
        engine.playRemove();
        engine.playLaunch();
        engine.playClear(true);
        engine.updateAmbient(2, 0.75, true);
        engine.stopAmbient();
        engine.dispose();
      }).not.toThrow();
    });

    it('never creates or resumes AudioContext when forceMuted is true', () => {
      (globalThis as Record<string, unknown>).AudioContext = MockAudioContext;

      const engine = new SoundEngine({ forceMuted: true });
      engine.setUserMuted(false);
      engine.unlock();
      engine.playPlace();
      engine.playLaunch();
      engine.updateAmbient(2, 0.5, true);

      expect(MockAudioContext.instances).toHaveLength(0);
      expect(engine.isMuted()).toBe(true);
      engine.dispose();
    });
  });

  describe('userMuted toggling', () => {
    it('toggles cleanly when forceMuted is false', () => {
      const engine = new SoundEngine({ forceMuted: false, initialMuted: false });
      expect(engine.isForceMuted()).toBe(false);
      expect(engine.isMuted()).toBe(false);

      engine.setUserMuted(true);
      expect(engine.isMuted()).toBe(true);

      engine.setUserMuted(false);
      expect(engine.isMuted()).toBe(false);

      const initiallyMuted = new SoundEngine({ forceMuted: false, initialMuted: true });
      expect(initiallyMuted.isMuted()).toBe(true);
      initiallyMuted.setUserMuted(false);
      expect(initiallyMuted.isMuted()).toBe(false);
    });

    it('silences active ambient drone immediately when muted', () => {
      (globalThis as Record<string, unknown>).AudioContext = MockAudioContext;

      const engine = new SoundEngine({ forceMuted: false });
      engine.unlock();
      engine.updateAmbient(2, 0.8, true);

      const ctx = MockAudioContext.instances[0];
      expect(ctx).toBeDefined();
      const oscCountBeforeMute = ctx!.oscillators.length;
      expect(oscCountBeforeMute).toBeGreaterThanOrEqual(4);

      // Mute should ramp masterGain and ambient master gain down to 0
      engine.setUserMuted(true);
      expect(engine.isMuted()).toBe(true);

      const masterGain = ctx!.gainNodes[0]!;
      expect(masterGain.gain.setTargetAtTime).toHaveBeenCalledWith(0, expect.any(Number), expect.any(Number));

      // Calls while muted are clean no-ops
      engine.playPlace();
      engine.playResonance();
      engine.playClear(true);
      expect(ctx!.oscillators.length).toBe(oscCountBeforeMute);

      engine.dispose();
    });
  });

  describe('Node headless safety (no AudioContext)', () => {
    it('executes every public API method cleanly without throwing', () => {
      const engine = new SoundEngine({ forceMuted: false });

      const board: BoardConfig = {
        cols: 7,
        rows: 5,
        cells: [
          { kind: 'emitter', x: 0, y: 2, dir: 'E' },
          { kind: 'detector', id: 'd1', x: 4, y: 0, targetIntensity: 0.5 },
        ],
      };
      const pieces: PlacedPiece[] = [{ kind: 'mirror_slash', x: 4, y: 2 }];
      const result = solveBoard(board, pieces);

      expect(() => {
        engine.unlock();
        engine.playPlace();
        engine.playRotate();
        engine.playRemove();
        engine.playUndo();
        engine.playRedo();
        engine.playReset();
        engine.playSelect();
        engine.playError();

        engine.playLaunch();
        engine.playReflect();
        engine.playSplit();
        engine.playInterference('constructive');
        engine.playInterference('destructive');
        engine.playInterference('partial');
        engine.playResonance();
        engine.playGate(true);
        engine.playGate(false);
        engine.playObserver();
        engine.playDetectorLit();
        engine.playClear(false);
        engine.playClear(true);

        engine.updateAmbient(0, 0, false);
        engine.updateAmbient(2, 0.6, true);
        engine.updateAmbient(0, 0, false);
        engine.stopAmbient();

        engine.syncSimulationTick(result, 0, result.ticksSimulated + 1, board, pieces);
        engine.dispose();
        // Idempotent dispose and post-dispose safety
        engine.dispose();
        engine.playPlace();
        engine.updateAmbient(1, 1, true);
      }).not.toThrow();
    });
  });

  describe('Web Audio synthesis & lifecycle with mocked AudioContext', () => {
    it('initializes refined master gain + compressor on unlock and cleans up on dispose', () => {
      (globalThis as Record<string, unknown>).AudioContext = MockAudioContext;

      const engine = new SoundEngine({ forceMuted: false });
      expect(MockAudioContext.instances).toHaveLength(0);

      engine.unlock();
      expect(MockAudioContext.instances).toHaveLength(1);
      const ctx = MockAudioContext.instances[0]!;
      expect(ctx.compressors).toHaveLength(1);
      expect(ctx.gainNodes[0]!.gain.value).toBeCloseTo(0.2, 2);

      // Simulate suspended context resume on unlock
      ctx.state = 'suspended';
      engine.unlock();
      expect(ctx.resume).toHaveBeenCalledTimes(1);

      engine.playPlace();
      engine.playRotate();
      engine.playRemove();
      engine.playUndo();
      engine.playRedo();
      engine.playReset();
      engine.playSelect();
      engine.playError();
      engine.playLaunch();
      engine.playReflect();
      engine.playSplit();
      engine.playInterference('constructive');
      engine.playInterference('destructive');
      engine.playInterference('partial');
      engine.playResonance();
      engine.playGate(true);
      engine.playGate(false);
      engine.playObserver();
      engine.playDetectorLit();
      engine.playClear(false);
      engine.playClear(true);

      expect(ctx.oscillators.length).toBeGreaterThan(25);
      expect(ctx.bufferSources.length).toBeGreaterThan(5);

      // Start ambient then dispose
      engine.updateAmbient(1, 0.4, true);
      const ambientOscCount = ctx.oscillators.length;
      engine.updateAmbient(0, 0, false);
      engine.dispose();

      expect(ctx.close).toHaveBeenCalledTimes(1);
      // Ambient oscillators were stopped
      for (let i = ambientOscCount - 5; i < ambientOscCount; i++) {
        expect(ctx.oscillators[i]!.stop).toHaveBeenCalled();
      }
    });

    it('synchronizes simulation tick events in (prevTick, nextTick] without spamming', () => {
      const engine = new SoundEngine({ forceMuted: false });

      const spyResonance = vi.spyOn(engine, 'playResonance');
      const spyInterference = vi.spyOn(engine, 'playInterference');
      const spyGate = vi.spyOn(engine, 'playGate');
      const spyObserver = vi.spyOn(engine, 'playObserver');
      const spyDetector = vi.spyOn(engine, 'playDetectorLit');
      const spyReflect = vi.spyOn(engine, 'playReflect');
      const spySplit = vi.spyOn(engine, 'playSplit');

      const board: BoardConfig = {
        cols: 8,
        rows: 5,
        cells: [
          { kind: 'emitter', x: 0, y: 2, dir: 'E' },
          { kind: 'high_barrier', x: 4, y: 2 },
          { kind: 'intensity_gate', x: 5, y: 2, threshold: 0.5 },
          { kind: 'detector', id: 'detA', x: 7, y: 2, targetIntensity: 0.5 },
        ],
        fixedPieces: [{ kind: 'observer', x: 1, y: 2 }],
      };
      const placedPieces: PlacedPiece[] = [
        { kind: 'barrier_plate_v', x: 2, y: 2 },
        { kind: 'mirror_slash', x: 6, y: 1 },
        { kind: 'splitter_backslash', x: 6, y: 3 },
      ];

      const syntheticResult: SolveResult = {
        cols: 8,
        rows: 5,
        segments: [
          {
            from: { x: 6, y: 1 },
            to: { x: 6, y: 0 },
            dir: 'N',
            tick: 2,
            amp: { re: 1, im: 0 },
            intensity: 1,
            energy: 1,
            tag: '',
            kind: 'normal',
          },
          {
            from: { x: 6, y: 3 },
            to: { x: 7, y: 3 },
            dir: 'E',
            tick: 3,
            amp: { re: 0.707, im: 0 },
            intensity: 0.5,
            energy: 1,
            tag: '',
            kind: 'normal',
          },
        ],
        standingWaves: [
          {
            x: 3,
            y: 2,
            orientation: 'v',
            tick: 2,
            amp: { re: 1, im: 0 },
            intensity: 1,
            energy: 1,
            cavityLength: 1,
            tag: '',
            plateCoord: { x: 2, y: 2 },
            barrierCoord: { x: 4, y: 2 },
          },
        ],
        interferenceEvents: [
          {
            x: 5,
            y: 1,
            dir: 'E',
            tick: 3,
            energy: 1,
            tag: '',
            kind: 'constructive',
            inputIntensities: [0.5, 0.5],
            outputIntensity: 2,
            outputAmp: { re: 1.414, im: 0 },
          },
          {
            x: 5,
            y: 3,
            dir: 'E',
            tick: 4,
            energy: 1,
            tag: '',
            kind: 'destructive',
            inputIntensities: [0.5, 0.5],
            outputIntensity: 0,
            outputAmp: { re: 0, im: 0 },
          },
        ],
        gateEvents: [
          { x: 5, y: 2, tick: 4, opened: true, totalIntensity: 1, threshold: 0.5 },
          { x: 5, y: 2, tick: 5, opened: false, totalIntensity: 0.25, threshold: 0.5 },
        ],
        observerEvents: [
          {
            x: 1,
            y: 2,
            tick: 1,
            observerId: 'obs:1,2',
            inputTag: '',
            outputTag: 'obs:1,2',
            intensity: 1,
          },
        ],
        energyShiftEvents: [],
        detectors: {
          detA: {
            id: 'detA',
            x: 7,
            y: 2,
            kind: 'detector',
            receivedIntensity: 1,
            threshold: 0.5,
            satisfied: true,
            hits: [
              {
                tick: 6,
                dir: 'E',
                amp: { re: 1, im: 0 },
                intensity: 1,
                energy: 1,
                tag: 'obs:1,2',
              },
            ],
          },
        },
        allDetectorsSatisfied: true,
        ticksSimulated: 7,
        truncatedByMaxTicks: false,
        resonanceCount: 1,
      };

      // Tick window (0, 1] -> observer only
      engine.syncSimulationTick(syntheticResult, 0, 1, board, placedPieces);
      expect(spyObserver).toHaveBeenCalledTimes(1);
      expect(spyResonance).not.toHaveBeenCalled();

      // Tick window (1, 2] -> resonance + mirror reflect
      engine.syncSimulationTick(syntheticResult, 1, 2, board, placedPieces);
      expect(spyResonance).toHaveBeenCalledTimes(1);
      expect(spyReflect).toHaveBeenCalledTimes(1);
      expect(spySplit).not.toHaveBeenCalled();

      // Tick window (2, 3] -> constructive interference + splitter
      engine.syncSimulationTick(syntheticResult, 2, 3, board, placedPieces);
      expect(spyInterference).toHaveBeenCalledWith('constructive');
      expect(spySplit).toHaveBeenCalledTimes(1);

      // Tick window (3, 4] -> destructive interference + opened gate
      engine.syncSimulationTick(syntheticResult, 3, 4, board, placedPieces);
      expect(spyInterference).toHaveBeenCalledWith('destructive');
      expect(spyGate).toHaveBeenCalledWith(true);

      // Tick window (4, 5] -> blocked gate
      engine.syncSimulationTick(syntheticResult, 4, 5, board, placedPieces);
      expect(spyGate).toHaveBeenCalledWith(false);

      // Tick window (5, 6] -> detector lit
      engine.syncSimulationTick(syntheticResult, 5, 6, board, placedPieces);
      expect(spyDetector).toHaveBeenCalledTimes(1);

      // Reversed or empty window should be a no-op
      engine.syncSimulationTick(syntheticResult, 6, 6, board, placedPieces);
      engine.syncSimulationTick(syntheticResult, 6, 4, board, placedPieces);
      expect(spyDetector).toHaveBeenCalledTimes(1);
    });

    it('rate-limits rapid mirror reflections to prevent audio spam', () => {
      (globalThis as Record<string, unknown>).AudioContext = MockAudioContext;

      const engine = new SoundEngine({ forceMuted: false });
      engine.unlock();
      const ctx = MockAudioContext.instances[0]!;

      ctx.currentTime = 1.0;
      engine.playReflect();
      const afterFirst = ctx.oscillators.length;
      expect(afterFirst).toBeGreaterThan(0);

      // Too soon (20ms later) -> throttled
      ctx.currentTime = 1.02;
      engine.playReflect();
      expect(ctx.oscillators.length).toBe(afterFirst);

      // After cooldown (120ms later) -> plays again
      ctx.currentTime = 1.12;
      engine.playReflect();
      expect(ctx.oscillators.length).toBeGreaterThan(afterFirst);

      engine.dispose();
    });

    it('plays ascending pitch sweep for E1->E2 and descending sweep for E2->E1 via energyShiftEvents', () => {
      (globalThis as Record<string, unknown>).AudioContext = MockAudioContext;

      const engine = new SoundEngine({ forceMuted: false });
      engine.unlock();
      const ctx = MockAudioContext.instances[0]!;

      const spyEnergyShift = vi.spyOn(engine, 'playEnergyShift');
      const board: BoardConfig = {
        cells: [
          { kind: 'emitter', x: 0, y: 3, dir: 'E' },
          { kind: 'detector', id: 'd1', x: 7, y: 3, targetIntensity: 0.99 },
        ],
      };
      const placedPieces: PlacedPiece[] = [
        { kind: 'energy_shifter', x: 2, y: 3 },
        { kind: 'energy_shifter', x: 4, y: 3 },
      ];
      const result = solveBoard(board, placedPieces);
      expect(result.energyShiftEvents).toHaveLength(2);

      // Tick window covering first energy_shifter (E1 -> E2 at tick 2)
      ctx.currentTime = 1.0;
      const oscBeforeUp = ctx.oscillators.length;
      engine.syncSimulationTick(result, 1, 2.1, board, placedPieces);
      expect(spyEnergyShift).toHaveBeenCalledWith(2);

      const upOscs = ctx.oscillators.slice(oscBeforeUp);
      expect(upOscs.length).toBeGreaterThanOrEqual(2);
      const upStart = upOscs[0]!.frequency.setValueAtTime.mock.calls[0]?.[0] as number;
      const upEnd = upOscs[0]!.frequency.exponentialRampToValueAtTime.mock.calls[0]?.[0] as number;
      expect(upEnd).toBeGreaterThan(upStart);

      // Tick window covering second energy_shifter (E2 -> E1 at tick 4)
      ctx.currentTime = 1.4;
      const oscBeforeDown = ctx.oscillators.length;
      engine.syncSimulationTick(result, 3.1, 4.1, board, placedPieces);
      expect(spyEnergyShift).toHaveBeenCalledWith(1);

      const downOscs = ctx.oscillators.slice(oscBeforeDown);
      expect(downOscs.length).toBeGreaterThanOrEqual(2);
      const downStart = downOscs[0]!.frequency.setValueAtTime.mock.calls[0]?.[0] as number;
      const downEnd = downOscs[0]!.frequency.exponentialRampToValueAtTime.mock.calls[0]?.[0] as number;
      expect(downEnd).toBeLessThan(downStart);

      engine.dispose();
    });

    it('suppresses energyShiftEvents SFX when forceMuted or userMuted', () => {
      (globalThis as Record<string, unknown>).AudioContext = MockAudioContext;

      const board: BoardConfig = {
        cells: [
          { kind: 'emitter', x: 0, y: 3, dir: 'E' },
          { kind: 'detector', id: 'd1', x: 6, y: 3, targetIntensity: 0.99 },
        ],
      };
      const placedPieces: PlacedPiece[] = [{ kind: 'energy_shifter', x: 2, y: 3 }];
      const result = solveBoard(board, placedPieces);

      // 1. forceMuted (?mute=1): never instantiates AudioContext or plays sound
      const forcedEngine = new SoundEngine({ forceMuted: true });
      const spyForced = vi.spyOn(forcedEngine, 'playEnergyShift');
      forcedEngine.unlock();
      forcedEngine.syncSimulationTick(result, 0, 5, board, placedPieces);
      forcedEngine.playEnergyShift(2);
      expect(spyForced).toHaveBeenCalledTimes(1); // direct call only; syncSimulationTick bails early
      expect(MockAudioContext.instances).toHaveLength(0);
      forcedEngine.dispose();

      // 2. userMuted: creates context on unlock, but emits zero oscillators while muted
      const userEngine = new SoundEngine({ forceMuted: false, initialMuted: true });
      userEngine.unlock();
      const ctx = MockAudioContext.instances[0]!;
      const oscCountBefore = ctx.oscillators.length;
      userEngine.syncSimulationTick(result, 0, 5, board, placedPieces);
      userEngine.playEnergyShift(2);
      userEngine.playEnergyShift(1);
      expect(ctx.oscillators.length).toBe(oscCountBefore);
      userEngine.dispose();
    });
  });
});
