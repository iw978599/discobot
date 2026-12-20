import { createBuiltInPresets } from './builtInPresets';

// Until 2026-12-20 a lane could play Surge XT's engine (docs/SURGE_XT_PLAN.md says why it was taken out). A
// project, a file, a link or a preset from before may still hold such a sound, and everything read in goes
// through here first: it becomes the nearest of Discobot's own, and keeps what was the lane's rather than
// Surge's (its level, pan, sends, ducking, inserts, arpeggiator and glide).
//
// `level` is how loud the Surge patch was against the sound that takes its place, both at the same level, as
// measured on the day it was removed, so that the lane sits in the mix where it did.
const NEAREST: Record<string, { preset: string; level: number }> = {
  'punk-bass': { preset: 'builtin-bass-pro', level: 3.76 },
  'clipped-stab': { preset: 'builtin-pluck-stab', level: 3.38 },
  'sine-sub': { preset: 'builtin-bass-sub', level: 3.28 },
  'acid-line': { preset: 'builtin-bass-acid', level: 2.65 },
  'sync-lead': { preset: 'builtin-lead-odyssey', level: 1.05 },
  supersaw: { preset: 'builtin-lead-supersaw', level: 0.67 },
  'wide-pad': { preset: 'builtin-pad', level: 0.62 },
  'plucked-string': { preset: 'builtin-pluck-nylon', level: 1.67 },
  'fm-bell': { preset: 'builtin-pluck-bell', level: 1.94 },
};
const KEPT = ['pan', 'fxSends', 'fxReturn', 'duck', 'inserts', 'arpeggiator', 'portamento'];
const MOST_GAIN = 2;

type Loose = Record<string, unknown>;
const object = (value: unknown): Loose => (value !== null && typeof value === 'object' ? value as Loose : {});

function nearest(params: Loose) {
  const { preset: id, level } = NEAREST[String(object(params.surge).patch)] ?? NEAREST['punk-bass'];
  const preset = createBuiltInPresets().find(entry => entry.id === id)!;
  const gain = typeof params.gain === 'number' && Number.isFinite(params.gain) ? Math.max(0, Math.min(MOST_GAIN, params.gain * level)) : preset.params.gain;
  return {
    preset,
    params: { ...structuredClone(preset.params), gain, ...Object.fromEntries(KEPT.filter(key => params[key] !== undefined).map(key => [key, params[key]])) } as Loose,
  };
}

const onSurge = (params: unknown) => object(params).engine === 'surge';

// A sound's parameters alone.
export const withoutSurge = (params: Loose): Loose => (onSurge(params) ? nearest(params).params : params);

// A lane, or a scene's own sound for one, with the model and the name of the preset that go with the sound.
export function laneWithoutSurge(lane: Loose): Loose {
  if (!onSurge(lane.synthParams)) return lane;
  const { preset, params } = nearest(object(lane.synthParams));
  return { ...lane, synthParams: params, synthModelId: preset.modelId, synthModelParams: { ...preset.modelParams }, preset: preset.name };
}
