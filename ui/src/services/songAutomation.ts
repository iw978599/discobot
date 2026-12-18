import { AUTOMATABLE } from './automation';
import { FX_AUTOMATABLE, FX_PARAMS } from './fxAutomation';
import { LANE_PARAMS, type ParamRange } from './paramTargets';
import { laneName } from './lanes';
import { MAX_CLIP_TICK } from './audioTracks';
import { barTicks } from './patternLength';

// Automation laid along the song (docs/PROJECT_AUTOMATION_PLAN.md, stage 6): a few envelopes, each a
// line through points on the song's ticks (32nd notes from its first beat, as audio clips are placed)
// for one lane parameter or one shared-effect knob. In Song play mode an envelope replaces that
// parameter's scene automation and its own setting for the whole song; in Scene mode it is ignored,
// and the project's settings never change. A project with none stores none.

export const MAX_ENVELOPES = 8;
export const MAX_POINTS = 256;

export interface SongPoint { tick: number; value: number }
export interface SongEnvelope { id: string; target: string; points: SongPoint[] }
export type SongAutomation = SongEnvelope[];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isEnvelopeId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

export type SongTarget = { kind: 'lane'; lane: number; key: string; range: ParamRange } | { kind: 'fx'; key: string; range: ParamRange };

// `lane:<id>:<key>` for a parameter a lane can automate, on a lane that exists (when `lanes` is given),
// or `fx:<key>` for an effects knob that can be automated. Null for anything else.
export function parseTarget(target: unknown, lanes?: readonly number[]): SongTarget | null {
  if (typeof target !== 'string') return null;
  const parts = target.split(':');
  if (parts[0] === 'fx' && parts.length === 2 && FX_AUTOMATABLE.includes(parts[1])) return { kind: 'fx', key: parts[1], range: FX_PARAMS[parts[1]] };
  if (parts[0] === 'lane' && parts.length === 3 && /^[1-9]\d?$/.test(parts[1]) && AUTOMATABLE.includes(parts[2])) {
    const lane = Number(parts[1]);
    if (lanes && !lanes.includes(lane)) return null;
    return { kind: 'lane', lane, key: parts[2], range: LANE_PARAMS[parts[2]] };
  }
  return null;
}
export const laneTarget = (lane: number, key: string) => `lane:${lane}:${key}`;
export const fxTarget = (key: string) => `fx:${key}`;

const held = (range: ParamRange, value: number) => {
  const inside = Math.max(range.min, Math.min(range.max, value));
  return range.whole ? Math.round(inside) : inside;
};

// Points as the store keeps them: whole ticks from 0, in order, one to a tick (the later one wins), no more
// than MAX_POINTS, each value inside the parameter's range. Anything that is not a point is dropped.
export function sanitizePoints(value: unknown, range: ParamRange): SongPoint[] {
  const byTick = new Map<number, number>();
  for (const entry of Array.isArray(value) ? value : []) {
    const input = entry as { tick?: unknown; value?: unknown } | null;
    if (!input || typeof input.tick !== 'number' || typeof input.value !== 'number' || !Number.isFinite(input.tick) || !Number.isFinite(input.value)) continue;
    byTick.set(Math.round(Math.max(0, Math.min(MAX_CLIP_TICK, input.tick))), held(range, input.value));
  }
  return [...byTick].sort((a, b) => a[0] - b[0]).slice(0, MAX_POINTS).map(([tick, point]) => ({ tick, value: point }));
}

// Envelopes from storage, a file, a link, the account or another browser. At most MAX_ENVELOPES, one to a
// target, each on a lane that exists. Undefined when there are none, so a project without them stores nothing.
export function sanitizeSongAutomation(value: unknown, lanes: readonly number[]): SongAutomation | undefined {
  if (!Array.isArray(value)) return undefined;
  const result: SongAutomation = [], ids = new Set<string>(), targets = new Set<string>();
  for (const entry of value) {
    if (result.length >= MAX_ENVELOPES) break;
    const input = entry as { id?: unknown; target?: unknown; points?: unknown } | null;
    if (!input || !isEnvelopeId(input.id) || ids.has(input.id)) continue;
    const target = parseTarget(input.target, lanes);
    if (!target || targets.has(input.target as string)) continue;
    ids.add(input.id);
    targets.add(input.target as string);
    result.push({ id: input.id, target: input.target as string, points: sanitizePoints(input.points, target.range) });
  }
  return result.length ? result : undefined;
}

// What an envelope says at a tick: linear between its points, the first point's value before it and the
// last one's after. Null for an envelope with no points, which says nothing.
export function songAutomationAt(envelope: SongEnvelope, tick: number): number | null {
  const { points } = envelope;
  if (points.length === 0) return null;
  const range = parseTarget(envelope.target)?.range;
  const result = (value: number) => (range?.whole ? Math.round(value) : value);
  if (tick <= points[0].tick) return result(points[0].value);
  const last = points[points.length - 1];
  if (tick >= last.tick) return result(last.value);
  let high = 1;
  while (points[high].tick < tick) high += 1;
  const from = points[high - 1], to = points[high];
  return result(from.value + (to.value - from.value) * (tick - from.tick) / (to.tick - from.tick));
}

// Everything is read once a sixteenth, as the voice and the effects are sent: a song tick (a 32nd note) is
// held to the sixteenth it is in, which is an even tick because every bar is an even number of ticks.
export const sixteenthOf = (tick: number) => tick - (((tick % 2) + 2) % 2);

// A lane's envelope values at a song tick, by parameter key. Empty for a lane with none.
export function laneEnvelopeValues(automation: SongAutomation | undefined, lane: number, tick: number): Record<string, number> {
  const values: Record<string, number> = {};
  if (!automation) return values;
  const at = sixteenthOf(tick);
  for (const envelope of automation) {
    const target = parseTarget(envelope.target);
    if (target?.kind !== 'lane' || target.lane !== lane) continue;
    const value = songAutomationAt(envelope, at);
    if (value !== null) values[target.key] = value;
  }
  return values;
}

// The effects' envelope values at a song tick, by knob key.
export function fxEnvelopeValues(automation: SongAutomation | undefined, tick: number): Record<string, number> {
  const values: Record<string, number> = {};
  if (!automation) return values;
  const at = sixteenthOf(tick);
  for (const envelope of automation) {
    const target = parseTarget(envelope.target);
    if (target?.kind !== 'fx') continue;
    const value = songAutomationAt(envelope, at);
    if (value !== null) values[target.key] = value;
  }
  return values;
}

// The parameters of one lane that have an envelope with points, and whether any is a send.
export function laneEnvelopeKeys(automation: SongAutomation | undefined, lane: number): string[] {
  return (automation ?? []).flatMap(envelope => {
    const target = parseTarget(envelope.target);
    return target?.kind === 'lane' && target.lane === lane && envelope.points.length > 0 ? [target.key] : [];
  });
}
export const fxEnvelopeKeys = (automation: SongAutomation | undefined): string[] => (automation ?? []).flatMap(envelope => {
  const target = parseTarget(envelope.target);
  return target?.kind === 'fx' && envelope.points.length > 0 ? [target.key] : [];
});

// The envelopes left when a lane is taken away.
export function withoutLaneEnvelopes(automation: SongAutomation | undefined, lane: number): SongAutomation | undefined {
  const left = (automation ?? []).filter(envelope => {
    const target = parseTarget(envelope.target);
    return !(target?.kind === 'lane' && target.lane === lane);
  });
  return left.length ? left : undefined;
}

// An envelope's name: "Synth 2 Cutoff", "Delay mix". `names` gives each lane's own name where it has one.
export function targetLabel(target: string, names: Record<number, string | undefined> = {}): string {
  const parsed = parseTarget(target);
  if (!parsed) return target;
  return parsed.kind === 'lane' ? `${laneName(parsed.lane, names[parsed.lane])} ${parsed.range.label}` : parsed.range.label;
}

// The value for a height in an envelope's row: 0 at the bottom, 1 at the top, as the knob travels
// (a frequency or a time by ratio).
export function valueAtUnit(range: ParamRange, unit: number): number {
  const at = Math.max(0, Math.min(1, unit));
  const value = range.curve === 'log' ? range.min * Math.pow(range.max / range.min, at) : range.min + (range.max - range.min) * at;
  return held(range, value);
}

// The song tick each bar of an export starts on, bars of any time signature laid end to end.
export function barStartTicks(signatures: readonly unknown[]): number[] {
  let tick = 0;
  return signatures.map(signature => { const start = tick; tick += barTicks(signature); return start; });
}

// A lane's envelopes through a song export, read as the live scheduler reads them: `at` is the values for the
// step `index` of a bar of `steps` steps. Undefined for a lane with no envelope.
export interface SongLane { keys: readonly string[]; at: (bar: number, index: number, steps: number) => Record<string, number> }
export function songLaneOf(automation: SongAutomation | undefined, lane: number, signatures: readonly unknown[]): SongLane | undefined {
  const keys = laneEnvelopeKeys(automation, lane);
  if (keys.length === 0) return undefined;
  const starts = barStartTicks(signatures);
  return { keys, at: (bar, index, steps) => laneEnvelopeValues(automation, lane, starts[bar] + Math.floor(index * barTicks(signatures[bar]) / Math.max(1, steps))) };
}

// The effects' envelopes through a song export: a step is a sixteenth, two ticks.
export function songFxOf(automation: SongAutomation | undefined, signatures: readonly unknown[]): { keys: readonly string[]; at: (bar: number, step: number) => Record<string, number> } | undefined {
  const keys = fxEnvelopeKeys(automation);
  if (keys.length === 0) return undefined;
  const starts = barStartTicks(signatures);
  return { keys, at: (bar, step) => fxEnvelopeValues(automation, starts[bar] + step * 2) };
}
