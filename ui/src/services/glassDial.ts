// The Glass look's knob, as numbers: how far it turns, and how much of its ring is lit.
export const DIAL_TRAVEL = 270;

// The lit part of a knob's ring, as a dash pattern: from the left end up to the value, or, on a knob
// that goes both ways from nothing (`home` is where nothing is), from there to the value.
export function litArc(at: number, home = 0): string {
  const from = Math.min(at, home) * DIAL_TRAVEL, length = Math.abs(at - home) * DIAL_TRAVEL;
  return `0 ${from.toFixed(2)} ${length.toFixed(2)} 400`;
}

// Where nothing is along a knob's range: its left end, or part of the way along where it runs below zero.
export const dialHome = (min: number, max: number): number => (min < 0 && max > 0 ? -min / (max - min) : 0);
