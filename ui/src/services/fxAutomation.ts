import type { Automation, EffectsLoopState } from '../types';
import type { ParamRange } from './paramTargets';
import { EQ_DEFAULT, EQ_RANGE_DB, CHORUS_DEFAULT } from './effectSettings';
import { auxBuses } from './auxSettings';
import { type BarTime, copyBar, resizeBars, timeInBar, resizeEachBar } from './patternLength';
import { RAMP_POINTS, hasRamps, rampedValue, sanitizeRamps, withRamp } from './automationRamps';

// The shared effects' automation (docs/PROJECT_AUTOMATION_PLAN.md, stage 1) is kept on the scene,
// `scene.fxAutomation`, as a drum's is on its steps: for each automated knob, a value for every
// sixteenth of the scene (its bars times the bar's steps) or null for a step that has none. A step
// with a value sets the knob to it as that step begins and a step with none sets it back to where
// the project has it. Values are held for the step unless ramped (automationRamps.ts). The effects' own settings are never
// changed by it. Live playback (`AudioEngine.automateEffects`) and export (`fxTimeline`) both ask
// `fxStepValues`' kind of answer, so a rendered sweep is the one that was heard.

// The knobs that can be automated, each in its own range. Every one is an AudioParam, so a step's
// value is a glide and nothing is rebuilt. Not here: the delay's time (a moving time pitches the
// repeats), the reverb's decay and kind and the drive's amount and kind (each rebuilds a node),
// switches, rates and syncs.
export const FX_PARAMS: Record<string, ParamRange> = {
  'delay.mix': { label: 'Delay mix', min: 0, max: 1 },
  'delay.feedback': { label: 'Delay feedback', min: 0, max: 0.85 },
  'reverb.mix': { label: 'Reverb mix', min: 0, max: 1 },
  'phaser.mix': { label: 'Phaser mix', min: 0, max: 1 },
  'chorus.mix': { label: 'Chorus mix', min: 0, max: 1 },
  'drive.tone': { label: 'Drive tone', min: 0, max: 1 },
  'eq.low': { label: 'EQ low', min: -EQ_RANGE_DB, max: EQ_RANGE_DB },
  'eq.mid': { label: 'EQ mid', min: -EQ_RANGE_DB, max: EQ_RANGE_DB },
  'eq.high': { label: 'EQ high', min: -EQ_RANGE_DB, max: EQ_RANGE_DB },
  'returns.synth': { label: 'Synth return', min: 0, max: 1 },
  'returns.drums': { label: 'Drum return', min: 0, max: 1 },
  'auxA.level': { label: 'Aux A level', min: 0, max: 1 },
  'auxB.level': { label: 'Aux B level', min: 0, max: 1 },
};
export const FX_AUTOMATABLE: string[] = Object.keys(FX_PARAMS);

type Values = Array<number | null>;
export type FxValues = Record<string, number>;

export const fxAutomatedKeys = (automation: Automation | undefined): string[] => FX_AUTOMATABLE.filter(key => automation?.[key]?.some(value => value !== null));
export const hasFxAutomation = (automation: Automation | undefined): boolean => fxAutomatedKeys(automation).length > 0;

const held = (range: ParamRange, value: unknown): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(range.min, Math.min(range.max, value));
};

// Automation from storage, a file or an edit: only the knobs that can be automated, every value
// inside its range, and each list exactly as long as the scene. A knob left with no value is
// dropped, and with none left the answer is nothing, so a scene without automation is stored as
// it always was.
export function sanitizeFxAutomation(value: unknown, length: number): Automation | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const result: Automation = {};
  for (const key of FX_AUTOMATABLE) {
    const values = Object.prototype.hasOwnProperty.call(value, key) ? (value as Record<string, unknown>)[key] : undefined;
    if (!Array.isArray(values)) continue;
    const kept = Array.from({ length }, (_, step) => held(FX_PARAMS[key], values[step]));
    if (kept.some(entry => entry !== null)) result[key] = kept;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

// Every knob's values changed the same way. One left with no value is dropped.
function each(automation: Automation | undefined, change: (values: Values) => Values): Automation | undefined {
  const result: Automation = {};
  for (const key of fxAutomatedKeys(automation)) {
    const values = change(automation![key]);
    if (values.some(value => value !== null)) result[key] = values;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}
const none = () => null;

// The same edits a scene's steps have, made to its effects automation. A scene made longer or
// shorter in bars takes its automation with it as a drum's does: what is there goes round again, or
// the bars at the end are lost. `fitFxAutomation` is that, for a scene of `bars` bars of `perBar` steps.
export const fitFxAutomation = (automation: Automation | undefined, perBar: number, bars: number) =>
  each(automation, values => (values.length === perBar * bars ? values : resizeBars(values, perBar, bars, none)));
export const resizeFxAutomationBars = (automation: Automation | undefined, perBar: number, bars: number) => each(automation, values => resizeBars(values, perBar, bars, none));
export const resizeFxAutomationEachBar = (automation: Automation | undefined, perBar: number, nextPerBar: number) => each(automation, values => resizeEachBar(values, perBar, nextPerBar, none));
export const copyFxAutomationBar = (automation: Automation | undefined, perBar: number, from: number, to: number[]) => each(automation, values => copyBar(values, perBar, from, to));

// Some steps of one knob given values (one for each step named), or taken off them with null. A
// value is held to the knob's range. An unknown knob changes nothing.
export function withFxAutomationValues(automation: Automation | undefined, key: string, steps: number[], values: Values, length: number): Automation | undefined {
  if (!FX_AUTOMATABLE.includes(key)) return automation;
  const list = Array.from({ length }, (_, step) => automation?.[key]?.[step] ?? null);
  steps.forEach((step, index) => { if (Number.isInteger(step) && step >= 0 && step < length) list[step] = held(FX_PARAMS[key], values[index]); });
  const { [key]: _old, ...rest } = automation ?? {};
  const next = list.some(entry => entry !== null) ? { ...rest, [key]: list } : rest;
  return Object.keys(next).length > 0 ? next : undefined;
}

// A knob's automation taken away altogether.
export function withoutFxAutomation(automation: Automation | undefined, key: string): Automation | undefined {
  const { [key]: _gone, ...rest } = automation ?? {};
  return Object.keys(rest).length > 0 ? rest : undefined;
}

// Where the project has a knob: what a step with no value sets it to, and what its knob shows.
export function fxOwnValue(loop: EffectsLoopState, key: string): number {
  const chorus = loop.chorus ?? CHORUS_DEFAULT, eq = loop.eq ?? EQ_DEFAULT;
  switch (key) {
    case 'delay.mix': return loop.delay.mix;
    case 'delay.feedback': return loop.delay.feedback;
    case 'reverb.mix': return loop.reverb.mix;
    case 'phaser.mix': return loop.phaser.mix;
    case 'chorus.mix': return chorus.mix;
    case 'drive.tone': return loop.drive.tone;
    case 'eq.low': return eq.low;
    case 'eq.mid': return eq.mid;
    case 'eq.high': return eq.high;
    case 'returns.synth': return loop.returns.synth;
    case 'returns.drums': return loop.returns.drums;
    case 'auxA.level': return auxBuses(loop.aux)[0].level;
    case 'auxB.level': return auxBuses(loop.aux)[1].level;
    default: return FX_PARAMS[key]?.min ?? 0;
  }
}

// What the effects are set to as a step begins: every knob this scene automates, and every knob a
// person is holding while recording (`heldValues`), each at the step's value, or the project's own
// where the step has none. Null when there is nothing to set.
// With `ramp`, a ramped knob is where its glide is `sub` points of RAMP_POINTS into the step (docs/PROJECT_AUTOMATION_PLAN.md, stage 2).
export interface FxRamp { keys: readonly string[] | undefined; perBar: number; sub: number }
export function fxStepValues(automation: Automation | undefined, step: number, loop: EffectsLoopState, heldValues?: Record<string, number>, ramp?: FxRamp): FxValues | null {
  const keys = new Set([...fxAutomatedKeys(automation), ...Object.keys(heldValues ?? {}).filter(key => FX_AUTOMATABLE.includes(key))]);
  if (keys.size === 0) return null;
  const at = (key: string) => (ramp?.keys?.includes(key) && automation?.[key] ? rampedValue(automation[key], step + ramp.sub / RAMP_POINTS, ramp.perBar) : automation?.[key]?.[step]);
  return Object.fromEntries([...keys].map(key => [key, heldValues?.[key] ?? at(key) ?? fxOwnValue(loop, key)]));
}

// A knob's ramp switched on or off in the scene's list.
export const withFxRamp = (ramps: string[] | undefined, key: string, on: boolean) => withRamp(ramps, key, on, FX_AUTOMATABLE);
export const sanitizeFxRamps = (value: unknown) => sanitizeRamps(value, FX_AUTOMATABLE);

// An export's effects automation: for each step of the arrangement, from its time on, the values of
// every knob any bar automates, as `fxStepValues` gives them. Empty when no bar automates anything,
// which leaves the export graph exactly as it was. `perBar` is each bar's steps.
export type FxTimeline = Array<{ time: number; values: FxValues }>;
// A bar whose ramped knobs have values has RAMP_POINTS entries to a step, the glide's points; any other has one.
// `song` is the song's envelopes (songAutomation.ts, stage 6): the knobs they name and, for a step, their values, which
// replace the scene's own and the project's for that knob. Without it the timeline is what it was.
export interface FxSongValues { keys: readonly string[]; at: (bar: number, step: number) => FxValues }
export function fxTimeline(automation: Array<Automation | undefined>, perBar: number[], times: BarTime[], loop: EffectsLoopState, ramps: Array<readonly string[] | undefined> = [], song?: FxSongValues): FxTimeline {
  const keys = FX_AUTOMATABLE.filter(key => automation.some(bar => bar?.[key]?.some(value => value !== null)) || song?.keys.includes(key));
  if (keys.length === 0) return [];
  return automation.flatMap((bar, index) => {
    const { start, duration } = times[index], steps = perBar[index], each = duration / Math.max(1, steps);
    const points = hasRamps(ramps[index], bar) ? RAMP_POINTS : 1;
    return Array.from({ length: steps * points }, (_, count) => {
      const step = Math.floor(count / points), sub = count % points;
      return {
        time: times[index].ticks ? timeInBar(times[index], (step + sub / RAMP_POINTS) / steps) : start + step * each + sub * each / RAMP_POINTS,
        values: { ...Object.fromEntries(keys.map(key => [key, (ramps[index]?.includes(key) && bar?.[key] ? rampedValue(bar[key], step + sub / RAMP_POINTS, steps) : bar?.[key]?.[step]) ?? fxOwnValue(loop, key)])), ...song?.at(index, step) },
      };
    });
  });
}

// Where a pass of Auto recording on the effects is kept among the lanes' and the drums' in
// `autoPassRef`: below the drums' places, so that no two meet.
export const FX_PASS_KEY = -100;

// A change to the effects as a knob sends it, split in two: the automatable knobs it moves away
// from where the project has them (`moved`, by key), and the rest of the change (`rest`) with those
// knobs left where they were, or null when nothing else changed.
export function splitFxAutomated(patch: Partial<EffectsLoopState>, loop: EffectsLoopState): { moved: FxValues; rest: Partial<EffectsLoopState> | null } {
  const next = { ...loop, ...patch } as EffectsLoopState;
  const moved: FxValues = {};
  for (const key of FX_AUTOMATABLE) {
    const now = fxOwnValue(next, key);
    if (Number.isFinite(now) && now !== fxOwnValue(loop, key)) moved[key] = now;
  }
  if (Object.keys(moved).length === 0) return { moved, rest: patch };
  // Each moved knob goes back to where the project has it, in what is left of the change.
  const rest = JSON.parse(JSON.stringify(patch)) as Record<string, any>;
  const keep = (group: string, field: string) => {
    const before = (loop as unknown as Record<string, Record<string, unknown> | undefined>)[group];
    if (!rest[group]) return;
    if (before && field in before) rest[group][field] = before[field]; else delete rest[group][field];
    if (Object.keys(rest[group]).length === 0) delete rest[group];
  };
  for (const key of Object.keys(moved)) {
    const [group, field] = key.split('.');
    if (group === 'auxA' || group === 'auxB') {
      if (rest.aux) rest.aux = auxBuses(loop.aux).map((bus, slot) => ({ ...(rest.aux[slot] ?? bus), ...(slot === (group === 'auxA' ? 0 : 1) ? { level: bus.level } : {}) }));
    } else if (group === 'returns' && rest.returns) rest.returns[field] = loop.returns[field as 'synth' | 'drums'];
    else keep(group, field);
  }
  // What is left counts only if it differs from the project's own settings.
  const was = (group: string) => (group === 'aux' ? auxBuses(loop.aux) : (loop as unknown as Record<string, unknown>)[group]);
  const changed = Object.keys(rest).some(group => JSON.stringify(rest[group]) !== JSON.stringify(was(group)));
  return { moved, rest: changed ? rest as Partial<EffectsLoopState> : null };
}
