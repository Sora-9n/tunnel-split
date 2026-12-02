/**
 * Prototype Single Source of Truth simulation constants.
 */
export const GRID_COLS = 11;
export const GRID_ROWS = 7;

/** Travel time per grid tile in seconds (used by renderer animation). */
export const TICK_DURATION = 0.19;

/** Hard upper bound on simulation ticks to prevent infinite mirror loops. */
export const MAX_TICKS = 42;

/** Wave packets with intensity (re^2 + im^2) below this cutoff are pruned. */
export const INTENSITY_CUTOFF = 0.01;

/** Floating-point tolerance for detector and intensity-gate threshold checks. */
export const FLOAT_EPS = 1e-6;

/** Default maximum allowed intensity on a dark detector (destructive interference port). */
export const DEFAULT_DARK_MAX_INTENSITY = 0.05;

/** Default intensity threshold for an intensity gate. */
export const DEFAULT_INTENSITY_GATE_THRESHOLD = 0.75;

/** Coherence tag representing an unobserved (coherent) quantum wave. */
export const COHERENT_TAG = '';
