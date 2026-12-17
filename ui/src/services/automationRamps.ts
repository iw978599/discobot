// Ramps between steps (docs/PROJECT_AUTOMATION_PLAN.md, stage 2). An automated parameter that is
// ramped glides from each step's value to the value of the next step in the same bar that has one,
// over the time between them; everything else about automation is as it was. A parameter that is not
// ramped is held for its step. Which parameters are ramped is a list of their keys, kept beside the
// automation it belongs to, absent when there is none. Live playback and export both ask the
// functions here, so a rendered glide is the one that was heard.

// How many points a step's glide is sent in: the step's start and the seven between it and the next.
export const RAMP_POINTS = 8;

type Values = ReadonlyArray<number | null | undefined>;

// What a ramped parameter is at a point of the pattern, `position` counted in steps (a step and a
// fraction of one). A step with a value starts there and glides to the next step of the bar that has
// one; the steps between hold no value of their own and are part of the glide. With no later value
// in the bar the step's value is held for the step, as an unramped one is. Before a bar's first
// value, and after a held last one, there is nothing: the sound's own setting plays (null). A ramp
// does not cross a bar line, so an export, which works a bar at a time, glides as the live pattern does.
export function rampedValue(values: Values, position: number, perBar: number): number | null {
  const step = Math.floor(position), bar = Math.max(1, Math.floor(perBar));
  const start = Math.floor(step / bar) * bar, end = Math.min(values.length, start + bar);
  let from = step;
  while (from >= start && typeof values[from] !== 'number') from--;
  if (from < start) return null;
  let to = from + 1;
  while (to < end && typeof values[to] !== 'number') to++;
  const here = values[from] as number;
  if (to >= end) return from === step ? here : null;
  return here + ((values[to] as number) - here) * ((position - from) / (to - from));
}

// Whether any ramped parameter has a value on a step of the pattern: where there is nothing to glide
// between, a step plays exactly as it did before ramps.
export const hasRamps = (ramps: readonly string[] | undefined, automation: Record<string, Values> | undefined): boolean =>
  Boolean(ramps?.some(key => automation?.[key]?.some(value => typeof value === 'number')));

// A list of ramped keys from storage, a file or an edit: only keys that can be automated, each once, in
// the order `allowed` has them. Nothing left is nothing, so a pattern without ramps is stored as it was.
export function sanitizeRamps(value: unknown, allowed: readonly string[]): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const kept = allowed.filter(key => value.includes(key));
  return kept.length > 0 ? kept : undefined;
}

// A parameter's ramp switched on or off in a list. A key that cannot be automated changes nothing.
export function withRamp(ramps: readonly string[] | undefined, key: string, on: boolean, allowed: readonly string[]): string[] | undefined {
  if (!allowed.includes(key)) return ramps ? [...ramps] : undefined;
  const rest = (ramps ?? []).filter(entry => entry !== key);
  return sanitizeRamps(on ? [...rest, key] : rest, allowed);
}
