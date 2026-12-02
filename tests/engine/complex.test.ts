import { describe, expect, it } from 'vitest';
import {
  addComplex,
  complex,
  complexIntensity,
  complexPhase,
  mulIComplex,
  negateComplex,
  tunnelReflectAmp,
  tunnelTransmitAmp,
} from '../../src/engine';

describe('complex amplitude math', () => {
  it('computes intensity and phase accurately', () => {
    expect(complexIntensity(complex(1, 0))).toBeCloseTo(1, 10);
    expect(complexIntensity(complex(0, -1))).toBeCloseTo(1, 10);
    expect(complexIntensity(complex(0.6, 0.8))).toBeCloseTo(1, 10);
    expect(complexPhase(complex(1, 0))).toBeCloseTo(0, 10);
    expect(complexPhase(complex(0, 1))).toBeCloseTo(Math.PI / 2, 10);
    expect(complexPhase(complex(-1, 0))).toBeCloseTo(Math.PI, 10);
  });

  it('inverts phase by π via negateComplex -> (-re, -im)', () => {
    const a = complex(0.3, -0.7);
    const inv = negateComplex(a);
    expect(inv.re).toBeCloseTo(-0.3, 10);
    expect(inv.im).toBeCloseTo(0.7, 10);
    expect(complexIntensity(inv)).toBeCloseTo(complexIntensity(a), 10);
  });

  it('multiplies by i via mulIComplex -> (-im, +re)', () => {
    const a = complex(0.4, 0.9);
    const rotated = mulIComplex(a);
    expect(rotated.re).toBeCloseTo(-0.9, 10);
    expect(rotated.im).toBeCloseTo(0.4, 10);
  });

  it('preserves energy on tunnel mirror transmit (amp/√2) and reflect (i*amp/√2)', () => {
    const amp = complex(0.6, -0.8);
    const t = tunnelTransmitAmp(amp);
    const r = tunnelReflectAmp(amp);

    expect(t.re).toBeCloseTo(0.6 / Math.SQRT2, 10);
    expect(t.im).toBeCloseTo(-0.8 / Math.SQRT2, 10);
    expect(r.re).toBeCloseTo(0.8 / Math.SQRT2, 10);
    expect(r.im).toBeCloseTo(0.6 / Math.SQRT2, 10);
    expect(complexIntensity(t) + complexIntensity(r)).toBeCloseTo(
      complexIntensity(amp),
      10,
    );
  });

  it('cancels opposite phases under complex addition', () => {
    const a = complex(0.5, -0.5);
    const sum = addComplex(a, negateComplex(a));
    expect(complexIntensity(sum)).toBeCloseTo(0, 10);
  });
});
