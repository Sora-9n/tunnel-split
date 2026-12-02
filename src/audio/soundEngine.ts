import {
  cellKey,
  type BoardConfig,
  type EnergyLevel,
  type InterferenceKind,
  type PieceKind,
  type PlacedPiece,
  type SolveResult,
} from '../engine';

export interface SoundEngineOptions {
  /** Hard mute override (e.g. from `?mute=1`). Never creates or resumes AudioContext. */
  readonly forceMuted?: boolean;
  /** Initial user-controlled mute preference. */
  readonly initialMuted?: boolean;
}

/** Refined master gain level keeping the instrument subtle and architectural. */
const MASTER_GAIN = 0.2;

/** Minimum intervals (seconds) between repeated simulation SFX triggers to avoid audio spam. */
const MIN_INTERVAL_REFLECT = 0.09;
const MIN_INTERVAL_SPLIT = 0.11;
const MIN_INTERVAL_RESONANCE = 0.12;
const MIN_INTERVAL_INTERFERENCE = 0.11;
const MIN_INTERVAL_GATE = 0.1;
const MIN_INTERVAL_OBSERVER = 0.08;
const MIN_INTERVAL_ENERGY_SHIFT = 0.09;
const MIN_INTERVAL_DETECTOR = 0.08;

/**
 * Pure-intonation D-major / D-Lydian harmonic palette (base D3 = 146.83 Hz).
 * Keeps overlapping ceramic, glass, and copper tones consonant.
 */
const FREQ = {
  D3: 146.83,
  A3: 220.25,
  D4: 293.66,
  E4: 330.37,
  FS4: 367.08,
  A4: 440.49,
  D5: 587.33,
  E5: 660.75,
  FS5: 734.16,
  A5: 880.99,
  D6: 1174.66,
  E6: 1321.5,
  FS6: 1468.32,
  A6: 1761.98,
} as const;

const REFLECT_HARMONICS = [FREQ.D6, FREQ.E6, FREQ.FS6] as const;

interface AmbientVoice {
  readonly osc: OscillatorNode;
  readonly gain: GainNode;
}

interface AmbientRig {
  readonly voices: readonly AmbientVoice[];
  readonly filter: BiquadFilterNode;
  readonly master: GainNode;
}

interface ToneOptions {
  readonly freq: number;
  readonly endFreq?: number;
  readonly type?: OscillatorType;
  readonly startTime: number;
  readonly attack?: number;
  readonly duration: number;
  readonly peakGain: number;
  readonly filterType?: BiquadFilterType;
  readonly filterFreq?: number;
  readonly filterEndFreq?: number;
  readonly filterQ?: number;
}

interface NoiseOptions {
  readonly startTime: number;
  readonly duration: number;
  readonly peakGain: number;
  readonly filterType?: BiquadFilterType;
  readonly filterFreq: number;
  readonly filterEndFreq?: number;
  readonly filterQ?: number;
}

interface GlobalAudioHost {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

/**
 * Inspects a URL query string (defaulting to `window.location.search` in browsers)
 * to determine whether `?mute=1` is set.
 */
export function isQueryMuted(search?: string): boolean {
  try {
    const raw =
      search ??
      (typeof window !== 'undefined' && typeof window.location?.search === 'string'
        ? window.location.search
        : '');
    if (!raw) {
      return false;
    }
    const params = new URLSearchParams(raw);
    return params.get('mute') === '1';
  } catch {
    return false;
  }
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function safeDisconnect(node: AudioNode | null | undefined): void {
  if (!node) {
    return;
  }
  try {
    node.disconnect();
  } catch {
    // Ignore disconnect errors on torn-down nodes.
  }
}

function safeStop(node: AudioScheduledSourceNode | null | undefined): void {
  if (!node) {
    return;
  }
  try {
    node.stop();
  } catch {
    // Ignore stop errors if already stopped or not started.
  }
}

/**
 * 100% procedural Web Audio API sound engine for TUNNEL SPLIT.
 * Aesthetic: architectural ceramic × cobalt glass × warm copper resonance instrument.
 */
export class SoundEngine {
  private readonly forceMuted: boolean;
  private userMuted: boolean;
  private disposed = false;

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambient: AmbientRig | null = null;

  private readonly lastTriggerTime = new Map<string, number>();
  private reflectCycleIndex = 0;

  constructor(options?: SoundEngineOptions) {
    this.forceMuted =
      options?.forceMuted !== undefined ? Boolean(options.forceMuted) : isQueryMuted();
    this.userMuted = Boolean(options?.initialMuted ?? false);
  }

  public isForceMuted(): boolean {
    return this.forceMuted;
  }

  public isMuted(): boolean {
    return this.forceMuted || this.userMuted;
  }

  public setUserMuted(muted: boolean): void {
    this.userMuted = Boolean(muted);
    if (this.forceMuted || this.disposed) {
      return;
    }

    if (this.isMuted()) {
      this.stopAmbient();
      if (this.ctx && this.masterGain && this.ctx.state !== 'closed') {
        const now = this.ctx.currentTime;
        try {
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setTargetAtTime(0, now, 0.015);
        } catch {
          // Ignore AudioParam scheduling errors in limited environments.
        }
      }
      return;
    }

    if (this.ctx && this.masterGain && this.ctx.state !== 'closed') {
      const now = this.ctx.currentTime;
      try {
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(MASTER_GAIN, now, 0.02);
      } catch {
        // Ignore AudioParam scheduling errors.
      }
      if (this.ctx.state === 'suspended') {
        this.safeResume(this.ctx);
      }
    }
  }

  /**
   * Lazily creates and resumes the AudioContext on a user gesture.
   * Clean no-op when `forceMuted` is true, when disposed, or when Web Audio is unavailable.
   */
  public unlock(): void {
    if (this.forceMuted || this.disposed) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || ctx.state === 'closed') {
      return;
    }
    if (ctx.state === 'suspended') {
      this.safeResume(ctx);
    }
  }

  // ---------------------------------------------------------------------------
  // Interaction SFX
  // ---------------------------------------------------------------------------

  /** Tactile ceramic click: short bandpassed noise + damped warm sine. */
  public playPlace(): void {
    const ctx = this.getPlayableContext(true);
    if (!ctx || !this.sfxBus) {
      return;
    }
    const now = ctx.currentTime;
    // Crisp porcelain tap transient
    this.scheduleNoise(ctx, this.sfxBus, {
      startTime: now,
      duration: 0.022,
      peakGain: 0.25,
      filterType: 'bandpass',
      filterFreq: 2450,
      filterEndFreq: 1650,
      filterQ: 3.2,
    });
    // Damped warm ceramic body
    this.scheduleTone(ctx, this.sfxBus, {
      freq: 345,
      endFreq: 210,
      type: 'sine',
      startTime: now,
      attack: 0.002,
      duration: 0.07,
      peakGain: 0.3,
    });
    // Subtle glaze overtone glint
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.D6,
      type: 'sine',
      startTime: now,
      attack: 0.001,
      duration: 0.032,
      peakGain: 0.055,
    });
  }

  /** Precision mechanical double-notch click. */
  public playRotate(): void {
    const ctx = this.getPlayableContext(true);
    if (!ctx || !this.sfxBus) {
      return;
    }
    const now = ctx.currentTime;
    // First detent notch
    this.scheduleNoise(ctx, this.sfxBus, {
      startTime: now,
      duration: 0.014,
      peakGain: 0.17,
      filterType: 'bandpass',
      filterFreq: 3150,
      filterQ: 4.5,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.E5,
      endFreq: 560,
      type: 'sine',
      startTime: now,
      attack: 0.001,
      duration: 0.024,
      peakGain: 0.15,
    });
    // Second locking notch
    const notch2 = now + 0.032;
    this.scheduleNoise(ctx, this.sfxBus, {
      startTime: notch2,
      duration: 0.016,
      peakGain: 0.2,
      filterType: 'bandpass',
      filterFreq: 3900,
      filterQ: 5.0,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.A5,
      endFreq: 780,
      type: 'sine',
      startTime: notch2,
      attack: 0.001,
      duration: 0.028,
      peakGain: 0.17,
    });
  }

  /** Soft descending ceramic lift. */
  public playRemove(): void {
    const ctx = this.getPlayableContext(true);
    if (!ctx || !this.sfxBus) {
      return;
    }
    const now = ctx.currentTime;
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.A4,
      endFreq: 248,
      type: 'triangle',
      startTime: now,
      attack: 0.004,
      duration: 0.09,
      peakGain: 0.2,
      filterType: 'lowpass',
      filterFreq: 1450,
    });
    this.scheduleNoise(ctx, this.sfxBus, {
      startTime: now,
      duration: 0.032,
      peakGain: 0.09,
      filterType: 'bandpass',
      filterFreq: 1850,
      filterEndFreq: 1100,
      filterQ: 2.0,
    });
  }

  /** Gentle stepped descending ceramic undo cue. */
  public playUndo(): void {
    const ctx = this.getPlayableContext(true);
    if (!ctx || !this.sfxBus) {
      return;
    }
    const now = ctx.currentTime;
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.A4,
      type: 'sine',
      startTime: now,
      attack: 0.003,
      duration: 0.06,
      peakGain: 0.15,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.E4,
      type: 'sine',
      startTime: now + 0.045,
      attack: 0.003,
      duration: 0.08,
      peakGain: 0.14,
    });
  }

  /** Gentle stepped ascending ceramic redo cue. */
  public playRedo(): void {
    const ctx = this.getPlayableContext(true);
    if (!ctx || !this.sfxBus) {
      return;
    }
    const now = ctx.currentTime;
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.E4,
      type: 'sine',
      startTime: now,
      attack: 0.003,
      duration: 0.06,
      peakGain: 0.14,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.A4,
      type: 'sine',
      startTime: now + 0.045,
      attack: 0.003,
      duration: 0.08,
      peakGain: 0.16,
    });
  }

  /** Clean sweeping ceramic clear. */
  public playReset(): void {
    const ctx = this.getPlayableContext(true);
    if (!ctx || !this.sfxBus) {
      return;
    }
    const now = ctx.currentTime;
    this.scheduleNoise(ctx, this.sfxBus, {
      startTime: now,
      duration: 0.22,
      peakGain: 0.16,
      filterType: 'bandpass',
      filterFreq: 2600,
      filterEndFreq: 520,
      filterQ: 1.8,
    });
    const notes = [FREQ.D5, FREQ.A4, FREQ.D4] as const;
    for (let i = 0; i < notes.length; i++) {
      const freq = notes[i];
      if (freq === undefined) {
        continue;
      }
      this.scheduleTone(ctx, this.sfxBus, {
        freq,
        type: 'sine',
        startTime: now + i * 0.04,
        attack: 0.004,
        duration: 0.1,
        peakGain: 0.13,
      });
    }
  }

  /** Very subtle micro-tick for piece/tool selection. */
  public playSelect(): void {
    const ctx = this.getPlayableContext(true);
    if (!ctx || !this.sfxBus) {
      return;
    }
    const now = ctx.currentTime;
    this.scheduleNoise(ctx, this.sfxBus, {
      startTime: now,
      duration: 0.011,
      peakGain: 0.085,
      filterType: 'bandpass',
      filterFreq: 3600,
      filterQ: 4.0,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.D6,
      type: 'sine',
      startTime: now,
      attack: 0.001,
      duration: 0.018,
      peakGain: 0.055,
    });
  }

  /** Muted low wood/ceramic thud for invalid placement or blocked action. */
  public playError(): void {
    const ctx = this.getPlayableContext(true);
    if (!ctx || !this.sfxBus) {
      return;
    }
    const now = ctx.currentTime;
    this.scheduleTone(ctx, this.sfxBus, {
      freq: 142,
      endFreq: 92,
      type: 'sine',
      startTime: now,
      attack: 0.003,
      duration: 0.115,
      peakGain: 0.27,
      filterType: 'lowpass',
      filterFreq: 420,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: 212,
      endFreq: 144,
      type: 'triangle',
      startTime: now,
      attack: 0.003,
      duration: 0.075,
      peakGain: 0.11,
      filterType: 'lowpass',
      filterFreq: 380,
    });
    this.scheduleNoise(ctx, this.sfxBus, {
      startTime: now,
      duration: 0.022,
      peakGain: 0.095,
      filterType: 'lowpass',
      filterFreq: 460,
    });
  }

  // ---------------------------------------------------------------------------
  // Simulation SFX
  // ---------------------------------------------------------------------------

  /** Clean harmonic quantum pulse onset. */
  public playLaunch(): void {
    const ctx = this.getPlayableContext(true);
    if (!ctx || !this.sfxBus) {
      return;
    }
    const now = ctx.currentTime;
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.D4,
      type: 'sine',
      startTime: now,
      attack: 0.014,
      duration: 0.27,
      peakGain: 0.22,
      filterType: 'lowpass',
      filterFreq: 900,
      filterEndFreq: 2800,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.A4,
      type: 'sine',
      startTime: now + 0.008,
      attack: 0.016,
      duration: 0.23,
      peakGain: 0.14,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.D5,
      type: 'triangle',
      startTime: now + 0.012,
      attack: 0.012,
      duration: 0.19,
      peakGain: 0.08,
      filterType: 'lowpass',
      filterFreq: 2400,
    });
  }

  /** Crisp high glass/mirror ping. */
  public playReflect(): void {
    const ctx = this.getPlayableContext(false);
    if (!ctx || !this.sfxBus) {
      return;
    }
    if (!this.canTrigger('reflect', ctx.currentTime, MIN_INTERVAL_REFLECT)) {
      return;
    }
    const now = ctx.currentTime;
    const baseFreq =
      REFLECT_HARMONICS[this.reflectCycleIndex % REFLECT_HARMONICS.length] ?? FREQ.D6;
    this.reflectCycleIndex = (this.reflectCycleIndex + 1) % REFLECT_HARMONICS.length;

    this.scheduleTone(ctx, this.sfxBus, {
      freq: baseFreq,
      type: 'sine',
      startTime: now,
      attack: 0.002,
      duration: 0.095,
      peakGain: 0.13,
    });
    // Delicate glass partial
    this.scheduleTone(ctx, this.sfxBus, {
      freq: baseFreq * 2.0,
      type: 'sine',
      startTime: now,
      attack: 0.001,
      duration: 0.04,
      peakGain: 0.03,
    });
  }

  /** Dual-harmonic beam-splitter shimmer. */
  public playSplit(): void {
    const ctx = this.getPlayableContext(false);
    if (!ctx || !this.sfxBus) {
      return;
    }
    if (!this.canTrigger('split', ctx.currentTime, MIN_INTERVAL_SPLIT)) {
      return;
    }
    const now = ctx.currentTime;
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.A5,
      type: 'sine',
      startTime: now,
      attack: 0.004,
      duration: 0.135,
      peakGain: 0.12,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.D6,
      type: 'sine',
      startTime: now + 0.018,
      attack: 0.004,
      duration: 0.155,
      peakGain: 0.1,
    });
    this.scheduleNoise(ctx, this.sfxBus, {
      startTime: now,
      duration: 0.036,
      peakGain: 0.045,
      filterType: 'highpass',
      filterFreq: 4200,
    });
  }

  /**
   * Quantum interference cue:
   * - constructive: bright resonant fifth swell
   * - destructive: muted phase-cancel hush
   * - partial: delicate neutral harmonic blend
   */
  public playInterference(kind: InterferenceKind): void {
    const ctx = this.getPlayableContext(false);
    if (!ctx || !this.sfxBus) {
      return;
    }
    if (!this.canTrigger(`interference:${kind}`, ctx.currentTime, MIN_INTERVAL_INTERFERENCE)) {
      return;
    }
    const now = ctx.currentTime;

    if (kind === 'constructive') {
      this.scheduleTone(ctx, this.sfxBus, {
        freq: FREQ.A4,
        type: 'sine',
        startTime: now,
        attack: 0.032,
        duration: 0.28,
        peakGain: 0.17,
      });
      this.scheduleTone(ctx, this.sfxBus, {
        freq: FREQ.E5,
        type: 'sine',
        startTime: now + 0.01,
        attack: 0.035,
        duration: 0.27,
        peakGain: 0.13,
      });
      this.scheduleTone(ctx, this.sfxBus, {
        freq: FREQ.A5,
        type: 'sine',
        startTime: now + 0.018,
        attack: 0.03,
        duration: 0.24,
        peakGain: 0.085,
      });
      return;
    }

    if (kind === 'destructive') {
      this.scheduleNoise(ctx, this.sfxBus, {
        startTime: now,
        duration: 0.145,
        peakGain: 0.15,
        filterType: 'bandpass',
        filterFreq: 1150,
        filterEndFreq: 360,
        filterQ: 2.5,
      });
      this.scheduleTone(ctx, this.sfxBus, {
        freq: FREQ.D4,
        endFreq: FREQ.A3,
        type: 'sine',
        startTime: now,
        attack: 0.008,
        duration: 0.1,
        peakGain: 0.11,
        filterType: 'lowpass',
        filterFreq: 680,
      });
      return;
    }

    // 'partial'
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.A4,
      type: 'sine',
      startTime: now,
      attack: 0.016,
      duration: 0.145,
      peakGain: 0.095,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.D5,
      type: 'sine',
      startTime: now + 0.008,
      attack: 0.016,
      duration: 0.135,
      peakGain: 0.065,
    });
  }

  /** Warm copper cavity harmonic ring for resonant tunneling. */
  public playResonance(): void {
    const ctx = this.getPlayableContext(false);
    if (!ctx || !this.sfxBus) {
      return;
    }
    if (!this.canTrigger('resonance', ctx.currentTime, MIN_INTERVAL_RESONANCE)) {
      return;
    }
    const now = ctx.currentTime;
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.D4,
      type: 'triangle',
      startTime: now,
      attack: 0.015,
      duration: 0.39,
      peakGain: 0.2,
      filterType: 'lowpass',
      filterFreq: 1250,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.A4,
      type: 'sine',
      startTime: now + 0.006,
      attack: 0.018,
      duration: 0.34,
      peakGain: 0.14,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.FS5,
      type: 'sine',
      startTime: now + 0.01,
      attack: 0.012,
      duration: 0.25,
      peakGain: 0.065,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.D6,
      type: 'sine',
      startTime: now + 0.012,
      attack: 0.008,
      duration: 0.16,
      peakGain: 0.032,
    });
  }

  /** Intensity gate cue: metallic copper relay latch chime (open) or damped low latch thud (blocked). */
  public playGate(opened: boolean): void {
    const ctx = this.getPlayableContext(false);
    if (!ctx || !this.sfxBus) {
      return;
    }
    if (!this.canTrigger(`gate:${opened ? 'open' : 'blocked'}`, ctx.currentTime, MIN_INTERVAL_GATE)) {
      return;
    }
    const now = ctx.currentTime;
    if (opened) {
      this.scheduleNoise(ctx, this.sfxBus, {
        startTime: now,
        duration: 0.013,
        peakGain: 0.13,
        filterType: 'bandpass',
        filterFreq: 2800,
        filterQ: 4.0,
      });
      this.scheduleTone(ctx, this.sfxBus, {
        freq: FREQ.D5,
        type: 'sine',
        startTime: now + 0.016,
        attack: 0.004,
        duration: 0.26,
        peakGain: 0.17,
      });
      this.scheduleTone(ctx, this.sfxBus, {
        freq: FREQ.A5,
        type: 'sine',
        startTime: now + 0.022,
        attack: 0.004,
        duration: 0.22,
        peakGain: 0.11,
      });
      return;
    }

    // Blocked gate
    this.scheduleNoise(ctx, this.sfxBus, {
      startTime: now,
      duration: 0.016,
      peakGain: 0.12,
      filterType: 'lowpass',
      filterFreq: 680,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: 186,
      endFreq: 126,
      type: 'sine',
      startTime: now,
      attack: 0.003,
      duration: 0.11,
      peakGain: 0.21,
      filterType: 'lowpass',
      filterFreq: 480,
    });
  }

  /** Delicate electromagnetic / Geiger micro-ping for quantum observer tagging. */
  public playObserver(): void {
    const ctx = this.getPlayableContext(false);
    if (!ctx || !this.sfxBus) {
      return;
    }
    if (!this.canTrigger('observer', ctx.currentTime, MIN_INTERVAL_OBSERVER)) {
      return;
    }
    const now = ctx.currentTime;
    this.scheduleNoise(ctx, this.sfxBus, {
      startTime: now,
      duration: 0.009,
      peakGain: 0.13,
      filterType: 'bandpass',
      filterFreq: 4650,
      filterQ: 7.0,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.A6,
      type: 'sine',
      startTime: now,
      attack: 0.001,
      duration: 0.052,
      peakGain: 0.095,
    });
  }

  /**
   * Quantum energy-level transition pitch-shift cue:
   * - E1 -> E2 (`toEnergy === 2`): crisp upward crystalline frequency glide
   * - E2 -> E1 (`toEnergy === 1`): warm downward resonant frequency glide
   */
  public playEnergyShift(toEnergy: EnergyLevel): void {
    const ctx = this.getPlayableContext(false);
    if (!ctx || !this.sfxBus) {
      return;
    }
    if (
      !this.canTrigger(
        `energyShift:${toEnergy}`,
        ctx.currentTime,
        MIN_INTERVAL_ENERGY_SHIFT,
      )
    ) {
      return;
    }
    const now = ctx.currentTime;

    if (toEnergy === 2) {
      // Ascending E1 -> E2 shift (D5 -> A5 + shimmering overtone A5 -> E6)
      this.scheduleTone(ctx, this.sfxBus, {
        freq: FREQ.D5,
        endFreq: FREQ.A5,
        type: 'sine',
        startTime: now,
        attack: 0.008,
        duration: 0.16,
        peakGain: 0.16,
      });
      this.scheduleTone(ctx, this.sfxBus, {
        freq: FREQ.A5,
        endFreq: FREQ.E6,
        type: 'triangle',
        startTime: now + 0.014,
        attack: 0.006,
        duration: 0.145,
        peakGain: 0.085,
        filterType: 'lowpass',
        filterFreq: 3800,
      });
      this.scheduleNoise(ctx, this.sfxBus, {
        startTime: now,
        duration: 0.032,
        peakGain: 0.045,
        filterType: 'bandpass',
        filterFreq: 2400,
        filterEndFreq: 4800,
        filterQ: 3.5,
      });
      return;
    }

    // Descending E2 -> E1 shift (A5 -> D5 + soft fifth E5 -> A4)
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.A5,
      endFreq: FREQ.D5,
      type: 'sine',
      startTime: now,
      attack: 0.008,
      duration: 0.16,
      peakGain: 0.15,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.E5,
      endFreq: FREQ.A4,
      type: 'triangle',
      startTime: now + 0.012,
      attack: 0.006,
      duration: 0.15,
      peakGain: 0.08,
      filterType: 'lowpass',
      filterFreq: 2600,
    });
  }

  /** Clear viridian bell harmonic for detector illumination. */
  public playDetectorLit(): void {
    const ctx = this.getPlayableContext(false);
    if (!ctx || !this.sfxBus) {
      return;
    }
    if (!this.canTrigger('detector', ctx.currentTime, MIN_INTERVAL_DETECTOR)) {
      return;
    }
    const now = ctx.currentTime;
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.D5,
      type: 'sine',
      startTime: now,
      attack: 0.004,
      duration: 0.38,
      peakGain: 0.19,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.FS5,
      type: 'sine',
      startTime: now + 0.005,
      attack: 0.004,
      duration: 0.32,
      peakGain: 0.13,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.D6,
      type: 'sine',
      startTime: now + 0.008,
      attack: 0.003,
      duration: 0.24,
      peakGain: 0.085,
    });
    this.scheduleTone(ctx, this.sfxBus, {
      freq: FREQ.D6 * 2,
      type: 'sine',
      startTime: now,
      attack: 0.001,
      duration: 0.045,
      peakGain: 0.032,
    });
  }

  /**
   * Pure-intonation chord resolution arpeggio on stage clear.
   * Adds shimmering fifth/octave harmonics when `parAchieved` is true.
   */
  public playClear(parAchieved: boolean): void {
    const ctx = this.getPlayableContext(false);
    if (!ctx || !this.sfxBus) {
      return;
    }
    const now = ctx.currentTime;
    const baseChord: readonly { freq: number; offset: number; gain: number; dur: number }[] = [
      { freq: FREQ.D4, offset: 0.0, gain: 0.17, dur: 0.7 },
      { freq: FREQ.FS4, offset: 0.075, gain: 0.15, dur: 0.68 },
      { freq: FREQ.A4, offset: 0.15, gain: 0.16, dur: 0.7 },
      { freq: FREQ.D5, offset: 0.225, gain: 0.19, dur: 0.82 },
    ];

    for (const note of baseChord) {
      this.scheduleTone(ctx, this.sfxBus, {
        freq: note.freq,
        type: 'sine',
        startTime: now + note.offset,
        attack: 0.012,
        duration: note.dur,
        peakGain: note.gain,
        filterType: 'lowpass',
        filterFreq: 4200,
      });
    }

    if (parAchieved) {
      const parCrown: readonly { freq: number; offset: number; gain: number; dur: number }[] = [
        { freq: FREQ.E5, offset: 0.3, gain: 0.1, dur: 0.72 },
        { freq: FREQ.A5, offset: 0.365, gain: 0.13, dur: 0.86 },
        { freq: FREQ.D6, offset: 0.435, gain: 0.11, dur: 0.96 },
      ];
      for (const note of parCrown) {
        this.scheduleTone(ctx, this.sfxBus, {
          freq: note.freq,
          type: 'sine',
          startTime: now + note.offset,
          attack: 0.014,
          duration: note.dur,
          peakGain: note.gain,
          filterType: 'lowpass',
          filterFreq: 4800,
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Dynamic Resonance Ambient Chord
  // ---------------------------------------------------------------------------

  /**
   * Smoothly ramps a gentle low-passed harmonic pad (D3 + A3 + E4 + F#4 + A4 overtones)
   * using `setTargetAtTime` based on `resonanceCount` and `detectorProgress` (0..1)
   * while `isRunning` is true, and smoothly fades to 0 when `!isRunning` or muted.
   */
  public updateAmbient(
    resonanceCount: number,
    detectorProgress: number,
    isRunning: boolean,
  ): void {
    if (this.disposed || this.isMuted()) {
      this.stopAmbient();
      return;
    }

    if (!isRunning) {
      this.fadeAmbientToZero(0.1);
      return;
    }

    const ctx = this.getPlayableContext(false);
    if (!ctx) {
      return;
    }

    const rig = this.ensureAmbientRig(ctx);
    if (!rig) {
      return;
    }

    const now = ctx.currentTime;
    const resFactor = clamp01(Math.max(0, resonanceCount) / 3);
    const progFactor = clamp01(detectorProgress);

    // Master pad swell remains subtle and refined
    const targetMaster = 0.09 + resFactor * 0.08 + progFactor * 0.07;
    const targetCutoff = 440 + resFactor * 480 + progFactor * 520;

    // Voice levels: D3 (root), A3 (fifth), E4 (resonance ninth), F#4 (major third), A4 (shimmer)
    const voiceTargets = [
      0.34 + progFactor * 0.08,
      0.24 + resFactor * 0.14,
      0.06 + resFactor * 0.24,
      0.04 + progFactor * 0.22,
      0.02 + resFactor * 0.1 + progFactor * 0.14,
    ] as const;

    const tau = 0.18;
    try {
      rig.master.gain.setTargetAtTime(targetMaster, now, tau);
      rig.filter.frequency.setTargetAtTime(targetCutoff, now, tau);
      for (let i = 0; i < rig.voices.length; i++) {
        const voice = rig.voices[i];
        const target = voiceTargets[i];
        if (voice && target !== undefined) {
          voice.gain.gain.setTargetAtTime(target, now, tau);
        }
      }
    } catch {
      // Ignore AudioParam errors on mocked or closed contexts.
    }
  }

  /** Smoothly and immediately silences any active ambient drone. */
  public stopAmbient(): void {
    this.fadeAmbientToZero(0.025);
  }

  // ---------------------------------------------------------------------------
  // Simulation Tick Synchronizer
  // ---------------------------------------------------------------------------

  /**
   * Scans events occurring in `(prevTick, nextTick]` and triggers rate-limited
   * procedural SFX tightly synchronized with the `0.19s/tile` beam animation.
   */
  public syncSimulationTick(
    result: SolveResult,
    prevTick: number,
    nextTick: number,
    board: BoardConfig,
    placedPieces: readonly PlacedPiece[],
  ): void {
    if (this.disposed || this.isMuted() || nextTick <= prevTick) {
      return;
    }

    const inWindow = (tick: number): boolean => tick > prevTick && tick <= nextTick;

    // 1. Standing waves -> warm copper cavity resonance
    let hasResonance = false;
    for (const sw of result.standingWaves) {
      if (inWindow(sw.tick)) {
        hasResonance = true;
        break;
      }
    }
    if (hasResonance) {
      this.playResonance();
    }

    // 2. Interference events -> constructive / destructive / partial
    const seenInterference = new Set<InterferenceKind>();
    for (const ev of result.interferenceEvents) {
      if (inWindow(ev.tick) && !seenInterference.has(ev.kind)) {
        seenInterference.add(ev.kind);
        this.playInterference(ev.kind);
      }
    }

    // 3. Intensity gates -> opened chime or blocked thud
    let gateOpened = false;
    let gateBlocked = false;
    for (const ev of result.gateEvents) {
      if (inWindow(ev.tick)) {
        if (ev.opened) {
          gateOpened = true;
        } else {
          gateBlocked = true;
        }
      }
    }
    if (gateOpened) {
      this.playGate(true);
    }
    if (gateBlocked) {
      this.playGate(false);
    }

    // 4. Quantum observers -> delicate micro-ping
    let hasObserver = false;
    for (const ev of result.observerEvents) {
      if (inWindow(ev.tick)) {
        hasObserver = true;
        break;
      }
    }
    if (hasObserver) {
      this.playObserver();
    }

    // 4b. Energy shifters -> ascending (E1->E2) / descending (E2->E1) pitch-shift glide
    const seenEnergyTargets = new Set<EnergyLevel>();
    for (const ev of result.energyShiftEvents) {
      if (inWindow(ev.tick) && !seenEnergyTargets.has(ev.toEnergy)) {
        seenEnergyTargets.add(ev.toEnergy);
        this.playEnergyShift(ev.toEnergy);
      }
    }

    // 5. Detector hits -> viridian bell harmonic
    let hasDetectorHit = false;
    let hasDarkDetectorViolation = false;
    for (const det of Object.values(result.detectors)) {
      for (const hit of det.hits) {
        if (inWindow(hit.tick)) {
          if (det.kind === 'detector') {
            hasDetectorHit = true;
          } else if (det.kind === 'dark_detector' && hit.intensity > det.threshold) {
            hasDarkDetectorViolation = true;
          }
          break;
        }
      }
    }
    if (hasDetectorHit) {
      this.playDetectorLit();
    } else if (hasDarkDetectorViolation) {
      this.playError();
    }

    // 6. Mirror / splitter hits -> rate-limited reflect / split cues
    const fixedCellKeys = new Set<string>();
    for (const cell of board.cells) {
      fixedCellKeys.add(cellKey(cell.x, cell.y));
    }

    const pieceKinds = new Map<string, PieceKind>();
    for (const piece of board.fixedPieces ?? []) {
      pieceKinds.set(cellKey(piece.x, piece.y), piece.kind);
    }
    for (const piece of placedPieces) {
      const key = cellKey(piece.x, piece.y);
      if (!fixedCellKeys.has(key) && !pieceKinds.has(key)) {
        pieceKinds.set(key, piece.kind);
      }
    }

    let hasMirrorHit = false;
    let hasSplitterHit = false;
    for (const seg of result.segments) {
      if (!inWindow(seg.tick)) {
        continue;
      }
      const kind = pieceKinds.get(cellKey(seg.from.x, seg.from.y));
      if (!kind) {
        continue;
      }
      if (kind === 'mirror_slash' || kind === 'mirror_backslash') {
        hasMirrorHit = true;
      } else if (kind === 'splitter_slash' || kind === 'splitter_backslash') {
        hasSplitterHit = true;
      }
      if (hasMirrorHit && hasSplitterHit) {
        break;
      }
    }
    if (hasMirrorHit) {
      this.playReflect();
    }
    if (hasSplitterHit) {
      this.playSplit();
    }
  }

  // ---------------------------------------------------------------------------
  // Cleanup
  // ---------------------------------------------------------------------------

  /** Cleanly stops all oscillators and closes the AudioContext. */
  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    if (this.ambient) {
      for (const voice of this.ambient.voices) {
        safeStop(voice.osc);
        safeDisconnect(voice.osc);
        safeDisconnect(voice.gain);
      }
      safeDisconnect(this.ambient.filter);
      safeDisconnect(this.ambient.master);
      this.ambient = null;
    }

    safeDisconnect(this.sfxBus);
    safeDisconnect(this.compressor);
    safeDisconnect(this.masterGain);

    this.sfxBus = null;
    this.compressor = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.lastTriggerTime.clear();

    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== 'closed' && typeof ctx.close === 'function') {
      try {
        const result = ctx.close();
        if (result && typeof result.catch === 'function') {
          result.catch(() => {});
        }
      } catch {
        // Ignore close errors in headless/mocked environments.
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Internal Web Audio Helpers
  // ---------------------------------------------------------------------------

  private ensureContext(): AudioContext | null {
    if (this.forceMuted || this.disposed) {
      return null;
    }
    if (this.ctx) {
      return this.ctx;
    }

    const host = globalThis as unknown as GlobalAudioHost;
    const AudioCtxCtor = host.AudioContext ?? host.webkitAudioContext;
    if (typeof AudioCtxCtor !== 'function') {
      return null;
    }

    try {
      const ctx = new AudioCtxCtor();
      const masterGain = ctx.createGain();
      masterGain.gain.value = this.isMuted() ? 0 : MASTER_GAIN;
      masterGain.connect(ctx.destination);

      let mixTarget: AudioNode = masterGain;
      let compressor: DynamicsCompressorNode | null = null;
      if (typeof ctx.createDynamicsCompressor === 'function') {
        compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.16;
        compressor.connect(masterGain);
        mixTarget = compressor;
      }

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 1.0;
      sfxBus.connect(mixTarget);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.compressor = compressor;
      this.sfxBus = sfxBus;
      return ctx;
    } catch {
      return null;
    }
  }

  private getPlayableContext(allowLazyInit: boolean): AudioContext | null {
    if (this.disposed || this.isMuted()) {
      return null;
    }
    if (!this.ctx) {
      if (!allowLazyInit) {
        return null;
      }
      this.ensureContext();
    }
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed') {
      return null;
    }
    if (ctx.state === 'suspended') {
      if (allowLazyInit) {
        this.safeResume(ctx);
      } else {
        return null;
      }
    }
    return ctx;
  }

  private safeResume(ctx: AudioContext): void {
    if (this.forceMuted || this.disposed || typeof ctx.resume !== 'function') {
      return;
    }
    try {
      const result = ctx.resume();
      if (result && typeof result.catch === 'function') {
        result.catch(() => {});
      }
    } catch {
      // Ignore resume failures in restricted autoplay contexts.
    }
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer) {
      return this.noiseBuffer;
    }
    if (typeof ctx.createBuffer !== 'function') {
      return null;
    }
    try {
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.max(1, Math.floor(sampleRate * 0.25));
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  private ensureAmbientRig(ctx: AudioContext): AmbientRig | null {
    if (this.ambient) {
      return this.ambient;
    }
    const mixTarget = this.compressor ?? this.masterGain;
    if (!mixTarget) {
      return null;
    }

    try {
      const master = ctx.createGain();
      master.gain.value = 0;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 460;
      filter.Q.value = 0.7;

      filter.connect(master);
      master.connect(mixTarget);

      const specs: readonly { freq: number; type: OscillatorType }[] = [
        { freq: FREQ.D3, type: 'sine' },
        { freq: FREQ.A3, type: 'triangle' },
        { freq: FREQ.E4, type: 'sine' },
        { freq: FREQ.FS4, type: 'sine' },
        { freq: FREQ.A4, type: 'sine' },
      ];

      const voices: AmbientVoice[] = [];
      for (const spec of specs) {
        const osc = ctx.createOscillator();
        osc.type = spec.type;
        osc.frequency.value = spec.freq;

        const gain = ctx.createGain();
        gain.gain.value = 0;

        osc.connect(gain);
        gain.connect(filter);
        osc.start(ctx.currentTime);
        voices.push({ osc, gain });
      }

      this.ambient = { voices, filter, master };
      return this.ambient;
    } catch {
      return null;
    }
  }

  private fadeAmbientToZero(timeConstant: number): void {
    if (!this.ambient || !this.ctx || this.ctx.state === 'closed') {
      return;
    }
    const now = this.ctx.currentTime;
    try {
      this.ambient.master.gain.setTargetAtTime(0, now, timeConstant);
      for (const voice of this.ambient.voices) {
        voice.gain.gain.setTargetAtTime(0, now, timeConstant);
      }
    } catch {
      // Ignore AudioParam scheduling errors.
    }
  }

  private canTrigger(key: string, now: number, minInterval: number): boolean {
    const last = this.lastTriggerTime.get(key);
    if (last !== undefined && now >= last && now - last < minInterval) {
      return false;
    }
    this.lastTriggerTime.set(key, now);
    return true;
  }

  private scheduleTone(ctx: AudioContext, destination: AudioNode, opts: ToneOptions): void {
    try {
      const osc = ctx.createOscillator();
      osc.type = opts.type ?? 'sine';
      osc.frequency.setValueAtTime(Math.max(20, opts.freq), opts.startTime);

      const attack = Math.max(0.001, opts.attack ?? 0.003);
      const duration = Math.max(attack + 0.005, opts.duration);
      const endTime = opts.startTime + duration;

      if (opts.endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), endTime);
      }

      const env = ctx.createGain();
      const peak = Math.max(0.0002, opts.peakGain);
      env.gain.setValueAtTime(0.0001, opts.startTime);
      env.gain.linearRampToValueAtTime(peak, opts.startTime + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, endTime);

      let filter: BiquadFilterNode | null = null;
      if (opts.filterFreq !== undefined) {
        filter = ctx.createBiquadFilter();
        filter.type = opts.filterType ?? 'lowpass';
        filter.frequency.setValueAtTime(Math.max(20, opts.filterFreq), opts.startTime);
        if (opts.filterEndFreq !== undefined) {
          filter.frequency.exponentialRampToValueAtTime(
            Math.max(20, opts.filterEndFreq),
            endTime,
          );
        }
        if (opts.filterQ !== undefined) {
          filter.Q.value = opts.filterQ;
        }
        osc.connect(filter);
        filter.connect(env);
      } else {
        osc.connect(env);
      }

      env.connect(destination);

      osc.onended = () => {
        safeDisconnect(osc);
        safeDisconnect(filter);
        safeDisconnect(env);
      };

      osc.start(opts.startTime);
      osc.stop(endTime + 0.015);
    } catch {
      // Never throw on audio scheduling failure.
    }
  }

  private scheduleNoise(ctx: AudioContext, destination: AudioNode, opts: NoiseOptions): void {
    const buffer = this.ensureNoiseBuffer(ctx);
    if (!buffer) {
      return;
    }
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = opts.filterType ?? 'bandpass';
      filter.frequency.setValueAtTime(Math.max(20, opts.filterFreq), opts.startTime);
      if (opts.filterQ !== undefined) {
        filter.Q.value = opts.filterQ;
      }

      const duration = Math.max(0.006, opts.duration);
      const endTime = opts.startTime + duration;
      if (opts.filterEndFreq !== undefined) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(20, opts.filterEndFreq), endTime);
      }

      const env = ctx.createGain();
      const peak = Math.max(0.0002, opts.peakGain);
      env.gain.setValueAtTime(0.0001, opts.startTime);
      env.gain.linearRampToValueAtTime(peak, opts.startTime + Math.min(0.003, duration * 0.25));
      env.gain.exponentialRampToValueAtTime(0.0001, endTime);

      src.connect(filter);
      filter.connect(env);
      env.connect(destination);

      src.onended = () => {
        safeDisconnect(src);
        safeDisconnect(filter);
        safeDisconnect(env);
      };

      src.start(opts.startTime);
      src.stop(endTime + 0.01);
    } catch {
      // Never throw on noise burst failure.
    }
  }
}
