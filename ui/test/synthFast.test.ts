import test from 'node:test';
import assert from 'node:assert/strict';
import { SynthCore } from '../../engine/src/synth/SynthCore.ts';
import { oscillator, wrap } from '../../engine/src/dsp.ts';
import { toVoiceParams } from '../../engine/src/synth/voiceParams.ts';
import { createBuiltInPresets } from '../src/services/builtInPresets.ts';

// The voice's short cuts (2026-12-20) make the same numbers as the long way round, to the last bit. They are
// held to it here by playing each sound twice: once as it is, and once with the short cuts undone.
const SR = 48000, BLOCK = 64, FRAMES = BLOCK * 400;
type Loose = Record<string, any>;

function play(params: Loose, longWay: boolean): Float32Array[] {
  const core = new SynthCore(SR) as Loose & SynthCore;
  if (longWay) {
    // Each copy of each oscillator on its own, its step held in range, whatever the sound.
    const each = (v: Loose, step: number, level1: number, level2: number, osc2Mod: number, pulseWidth = 0.5) => {
      const d = core.derived, p = core.params, hold = (value: number) => Math.max(0.000001, Math.min(0.45, value));
      let source = 0;
      for (let u = 0; u < d.unisonCount; u++) {
        const step1 = hold(step * d.unisonRatios[u]);
        v.phase1[u] = wrap(v.phase1[u] + step1);
        source += oscillator(p.oscType, v.phase1[u], step1, pulseWidth) * level1 * d.unisonLevels[u];
        if (level2 < 0) continue;
        const step2 = hold(step1 * d.osc2Ratio * osc2Mod);
        v.phase2[u] = wrap(v.phase2[u] + step2);
        source += oscillator(p.osc2Type, v.phase2[u], step2) * level2 * d.unisonLevels[u];
      }
      return source;
    };
    core.saws = each;
    core.plain = each;
  }
  core.setParams(toVoiceParams(params as never, 124));
  ['C2', 'G3', 'D4', 'A5', 'F7'].forEach((note, index) => core.noteOn({ note, velocity: 0.4 + index * 0.12, time: index * 0.05, duration: 0.2 }));
  core.setParams({ filterFreq: 900, pan: 0.4, spread: 0.2, detune: 30 }, 0.25);
  const left = new Float32Array(FRAMES), right = new Float32Array(FRAMES);
  for (let at = 0; at < FRAMES; at += BLOCK) {
    // Nothing remembered from the block before: every answer is worked out again.
    if (longWay) for (const voice of core.voices) voice.memo.fill(Number.NaN);
    core.process(left.subarray(at, at + BLOCK), right.subarray(at, at + BLOCK));
  }
  return [left, right];
}

const same = (name: string, params: Loose) => {
  const quick = play(params, false), long = play(params, true);
  assert.ok(quick[0].some(value => Math.abs(value) > 1e-4), `${name} sounds`);
  for (const side of [0, 1]) assert.equal(quick[side].findIndex((value, at) => value !== long[side][at]), -1, `${name} is the same on every sample`);
};

test('every built-in sound is the same with the voice\'s short cuts as without them', () => {
  for (const preset of createBuiltInPresets()) same(preset.name, preset.params);
});

test('and so are copies of every shape, moved by vibrato, the pulse width and routes', () => {
  const strings = createBuiltInPresets().find(preset => preset.id === 'builtin-pad-strings')!.params as Loose;
  for (const type of ['sawtooth', 'square', 'triangle', 'sine']) for (const second of ['sawtooth', 'square', null]) {
    same(`${type} and ${second}`, {
      ...strings, oscillator: { ...strings.oscillator, type }, oscillator2: { ...strings.oscillator2, enabled: second !== null, type: second ?? 'sawtooth', semitones: 7 },
      unison: { voices: 5, detune: 0.6, mix: 0.7 }, lfo1: { ...strings.lfo1, enabled: true, target: 'pulseWidth', waveform: 'triangle', rate: 4, depth: 0.8, retrigger: true },
      modMatrix: [{ source: 'lfo2', destination: 'osc2Pitch', depth: 0.2 }, { source: 'velocity', destination: 'pan', depth: 0.5 }],
    });
  }
});
