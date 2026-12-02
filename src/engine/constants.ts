/**
 * Simulation constants (v2 unified potential barrier & energy-level physics).
 */
export const GRID_COLS = 11;
export const GRID_ROWS = 7;

/** Travel time per grid tile in seconds (used by renderer animation). */
export const TICK_DURATION = 0.19;

/** Hard upper bound on simulation ticks to prevent infinite mirror/cavity loops. */
export const MAX_TICKS = 42;

/** Wave packets with intensity (re^2 + im^2) below this cutoff are pruned. */
export const INTENSITY_CUTOFF = 0.01;

/** Floating-point tolerance for detector, intensity-gate, and resonance phase checks. */
export const FLOAT_EPS = 1e-6;

/** Default maximum allowed intensity on a dark detector (destructive interference port). */
export const DEFAULT_DARK_MAX_INTENSITY = 0.05;

/** Default intensity threshold for an intensity gate. */
export const DEFAULT_INTENSITY_GATE_THRESHOLD = 0.75;

/** Coherence tag representing an unobserved (coherent) quantum wave. */
export const COHERENT_TAG = '';

/** Discrete energy levels: E1 (standard) and E2 (high). */
export type EnergyLevel = 1 | 2;

export const DEFAULT_ENERGY: EnergyLevel = 1;

/** Wavenumbers k_E (radians per tile): k1 = π/2, k2 = 3π/4. */
export const ENERGY_WAVENUMBER: Readonly<Record<EnergyLevel, number>> = {
  1: Math.PI / 2,
  2: (3 * Math.PI) / 4,
};

/** Single-barrier partial tunneling amplitudes: T = 0.25 (amp 0.5), R = 0.75 (amp √0.75). */
export const BARRIER_TRANSMIT_AMP = 0.5;
export const BARRIER_REFLECT_AMP = Math.sqrt(0.75);

/** Maximum number of empty/phase tiles L between two resonating barriers (L ∈ {1, 2, 3}). */
export const MAX_CAVITY_LENGTH = 3;
