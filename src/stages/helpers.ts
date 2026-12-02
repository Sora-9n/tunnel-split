import type { PlacedFixedCell } from '../engine';

export function wallRow(y: number, xs: readonly number[]): PlacedFixedCell[] {
  return xs.map((x) => ({ kind: 'wall', x, y }));
}

export function wallCol(x: number, ys: readonly number[]): PlacedFixedCell[] {
  return ys.map((y) => ({ kind: 'wall', x, y }));
}
