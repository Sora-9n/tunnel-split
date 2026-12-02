/**
 * Continuous neon color mapping for quantum wave phase φ = atan2(im, re):
 *   φ =  0     -> Neon Cyan    #22D3EE  (34,  211, 238)
 *   φ = +π/2   -> Neon Emerald #34D399  (52,  211, 153)
 *   φ =  π/-π  -> Neon Coral   #F43F5E  (244,  63,  94)
 *   φ = -π/2   -> Neon Violet  #A78BFA  (167, 139, 250)
 *
 * Decoherent (observer-measured) beams use Amber Gold #F59E0B (245, 158, 11).
 */

export interface PhaseColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly hex: string;
  readonly rgb: string;
  readonly coreHex: string;
}

interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

const ANCHOR_0: Rgb = { r: 34, g: 211, b: 238 }; // #22D3EE Neon Cyan
const ANCHOR_HALF_PI: Rgb = { r: 52, g: 211, b: 153 }; // #34D399 Neon Emerald
const ANCHOR_PI: Rgb = { r: 244, g: 63, b: 94 }; // #F43F5E Neon Magenta/Coral
const ANCHOR_THREE_HALF_PI: Rgb = { r: 167, g: 139, b: 250 }; // #A78BFA Neon Violet

export const DECOHERENT_COLOR: PhaseColor = Object.freeze({
  r: 245,
  g: 158,
  b: 11,
  hex: '#F59E0B',
  rgb: '245, 158, 11',
  coreHex: '#FEF3C7',
});

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0');
}

function lerpRgb(a: Rgb, b: Rgb, t: number): PhaseColor {
  const r = Math.round(a.r + (b.r - a.r) * t);
  const g = Math.round(a.g + (b.g - a.g) * t);
  const bl = Math.round(a.b + (b.b - a.b) * t);

  // Tinted bright near-white filament core for authentic neon bloom
  const cr = Math.round(r + (255 - r) * 0.72);
  const cg = Math.round(g + (255 - g) * 0.72);
  const cb = Math.round(bl + (255 - bl) * 0.72);

  return {
    r,
    g,
    b: bl,
    hex: `#${toHexByte(r)}${toHexByte(g)}${toHexByte(bl)}`,
    rgb: `${r}, ${g}, ${bl}`,
    coreHex: `#${toHexByte(cr)}${toHexByte(cg)}${toHexByte(cb)}`,
  };
}

/**
 * Continuously maps any phase angle (radians) onto the 4-anchor neon phase wheel.
 */
export function phaseToNeonColor(rad: number): PhaseColor {
  const twoPi = Math.PI * 2;
  let norm = rad % twoPi;
  if (norm < 0) {
    norm += twoPi;
  }

  const quadrant = norm / (Math.PI * 0.5); // [0, 4)
  if (quadrant < 1) {
    return lerpRgb(ANCHOR_0, ANCHOR_HALF_PI, quadrant);
  }
  if (quadrant < 2) {
    return lerpRgb(ANCHOR_HALF_PI, ANCHOR_PI, quadrant - 1);
  }
  if (quadrant < 3) {
    return lerpRgb(ANCHOR_PI, ANCHOR_THREE_HALF_PI, quadrant - 2);
  }
  return lerpRgb(ANCHOR_THREE_HALF_PI, ANCHOR_0, quadrant - 3);
}
