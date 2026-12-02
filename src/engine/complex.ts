export interface Complex {
  readonly re: number;
  readonly im: number;
}

export const COMPLEX_ZERO: Complex = Object.freeze({ re: 0, im: 0 });
export const COMPLEX_ONE: Complex = Object.freeze({ re: 1, im: 0 });

export const INV_SQRT2 = Math.SQRT1_2;

export function complex(re: number, im = 0): Complex {
  return { re, im };
}

export function addComplex(a: Complex, b: Complex): Complex {
  return { re: a.re + b.re, im: a.im + b.im };
}

/** Phase π inversion: amp -> (-re, -im). Used by normal mirrors, phase_pi, and barrier reflection. */
export function negateComplex(a: Complex): Complex {
  return { re: -a.re, im: -a.im };
}

export function scaleComplex(a: Complex, factor: number): Complex {
  return { re: a.re * factor, im: a.im * factor };
}

/** Multiply by imaginary unit i (+π/2 phase shift): (re, im) -> (-im, +re). */
export function mulIComplex(a: Complex): Complex {
  return { re: -a.im, im: a.re };
}

/** Rotate complex amplitude by deltaRad, snapping exact π/2 multiples cleanly. */
export function rotatePhaseComplex(a: Complex, deltaRad: number): Complex {
  const twoPi = Math.PI * 2;
  let norm = deltaRad % twoPi;
  if (norm < 0) {
    norm += twoPi;
  }
  const quarter = Math.PI * 0.5;
  const idx = Math.round(norm / quarter) % 4;
  const snapped = idx * quarter;
  const diff = Math.min(Math.abs(norm - snapped), twoPi - Math.abs(norm - snapped));

  if (diff < 1e-9) {
    switch (idx) {
      case 0:
        return a;
      case 1:
        return mulIComplex(a);
      case 2:
        return negateComplex(a);
      default:
        return { re: a.im, im: -a.re };
    }
  }

  const c = Math.cos(deltaRad);
  const s = Math.sin(deltaRad);
  return {
    re: a.re * c - a.im * s,
    im: a.re * s + a.im * c,
  };
}

/** Half mirror transmitted amplitude: amp / √2 (no phase change). */
export function tunnelTransmitAmp(a: Complex): Complex {
  return { re: a.re * INV_SQRT2, im: a.im * INV_SQRT2 };
}

/** Half mirror reflected amplitude: i * amp / √2 = (-im / √2, +re / √2). */
export function tunnelReflectAmp(a: Complex): Complex {
  return { re: -a.im * INV_SQRT2, im: a.re * INV_SQRT2 };
}

/** Squared magnitude |amp|^2 = re^2 + im^2 (probability intensity). */
export function complexIntensity(a: Complex): number {
  return a.re * a.re + a.im * a.im;
}

/** Phase angle in radians in (-π, π]. */
export function complexPhase(a: Complex): number {
  return Math.atan2(a.im, a.re);
}
