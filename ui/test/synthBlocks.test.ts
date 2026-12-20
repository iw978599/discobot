import test from 'node:test';
import assert from 'node:assert/strict';
import { SynthCore, type SynthSample } from '../../engine/src/synth/SynthCore.ts';
import { DrumCore } from '../../engine/src/drums/DrumCore.ts';
import { toVoiceParams } from '../../engine/src/synth/voiceParams.ts';
import { createBuiltInPresets } from '../src/services/builtInPresets.ts';
import { DRUM_INSTRUMENTS, DRUM_KITS } from '../src/services/drumKits.ts';

// The voices and the drums are made a chunk at a time, with whatever does not move in a chunk worked out once
// (engine/src/synth/stages.ts). Made a single sample at a time there is nothing to be worked out once, so the two
// must give the same numbers, to the last bit, whatever happens in the middle of a chunk.
const SR = 48000, FRAMES = 128 * 130;
type Loose = Record<string, any>;
const wave = (length: number, turn: number) => Float32Array.from({ length }, (_, i) => Math.sin(i * turn) * 0.7 + Math.sin(i * turn * 3.1) * 0.2);
const RECORDING: SynthSample = { data: wave(6000, 0.06), rate: 44100, root: 60, zones: [{ data: wave(4000, 0.1), rate: 32000, root: 72, loopStart: 300, loopEnd: 3800 }] };
const CYCLES: SynthSample = { data: wave(1024, 2 * Math.PI / 256), rate: SR, frame: 256 };

function play(params: Loose, sample: SynthSample | null, block: number): Float32Array[] {
  const core = new SynthCore(SR);
  core.setParams(toVoiceParams(params as never, 124));
  if (sample) core.setSample(sample);
  // None of these falls on the edge of a block of 128: notes beginning, let go, stolen and running out.
  ['C2', 'G3', 'D4', 'A5', 'F7', 'C4', 'E4', 'G4', 'B4', 'D5'].forEach((note, n) => core.noteOn({ note, velocity: 0.4 + n * 0.05, time: 0.0007 + n * 0.0131, duration: n % 3 === 2 ? undefined : 0.04 + n * 0.011 }));
  core.setParams({ filterFreq: 900, pan: 0.4, detune: 30 }, 0.1013);
  core.setParams({ pulseWidth: 0.2, gain: 0.5 }, 0.2021);
  const left = new Float32Array(FRAMES), right = new Float32Array(FRAMES);
  for (let at = 0; at < FRAMES; at += block) {
    if (at === 128 * 60) { core.setBend(0.7); core.setWheel(0.8); }
    if (at === 128 * 90) core.allNotesOff(0.05);
    core.process(left.subarray(at, at + block), right.subarray(at, at + block));
  }
  return [left, right];
}

function same(name: string, params: Loose, sample: SynthSample | null = null) {
  const blocks = play(params, sample, 128), singles = play(params, sample, 1);
  assert.ok(blocks[0].some(value => Math.abs(value) > 1e-4), `${name} sounds`);
  for (const side of [0, 1]) assert.equal(blocks[side].findIndex((value, at) => value !== singles[side][at]), -1, `${name} is the same on every sample`);
}

const presets = createBuiltInPresets(), strings = presets.find(preset => preset.id === 'builtin-pad-strings')!.params as Loose;

test('every built-in sound is the same made in blocks as one sample at a time', () => {
  for (const preset of presets) same(preset.name, preset.params, preset.params.engine === 'sample' ? RECORDING : null);
});

test('so are sounds with everything moving at once', () => {
  const moving = {
    ...strings, unison: { voices: 5, detune: 0.6, mix: 0.7 }, mixer: { ...strings.mixer, sub: 0.4, noise: 0.3 }, portamento: { ...strings.portamento, enabled: true, glide: 0.03 },
    lfo1: { ...strings.lfo1, enabled: true, target: 'pulseWidth', waveform: 'triangle', rate: 9, depth: 0.8, retrigger: true }, lfo2: { ...strings.lfo2, enabled: true, target: 'filter', rate: 13, depth: 0.5, retrigger: false },
    modMatrix: [{ source: 'random', destination: 'pan', depth: 0.6 }, { source: 'lfo2', destination: 'osc2Pitch', depth: 0.2 }, { source: 'filterEnv', destination: 'pitch', depth: 0.3 }, { source: 'modWheel', destination: 'amp', depth: -0.5 }, { source: 'velocity', destination: 'filter', depth: 0.4 }],
    layer: { enabled: true, mix: 0.5, detune: 12, brightness: 1, width: 0.6, attack: 0.02 },
  };
  for (const type of ['sawtooth', 'square', 'triangle', 'sine']) same(`${type}, layered and routed`, { ...moving, oscillator: { ...strings.oscillator, type } });
  for (const model of ['svf', 'ladder', 'ms20']) for (const filter of ['lowpass', 'highpass', 'bandpass', 'notch']) same(`${model} ${filter}`, { ...moving, filter: { ...strings.filter, model, type: filter, slope: 24, q: 9, highpass: 200, drive: 0.5, envAmount: 0.6 } });
  same('sync and ring', { ...moving, oscillator2: { ...strings.oscillator2, semitones: 7, sync: true }, mixer: { ...moving.mixer, ring: 0.5 } });
  same('one voice, gliding', { ...moving, voiceMode: 'mono', layer: { ...moving.layer, enabled: false }, portamento: { ...moving.portamento, speed: true } });
  same('operators', { ...moving, engine: 'fm' });
  same('inserts', { ...strings, inserts: { drive: 0.4, tone: 0.3, chorus: { mix: 0.5, depth: 0.5, rate: 2 }, delay: { mix: 0.4, time: 0.05, feedback: 0.5 } } });
});

test('and recordings, looped, run out part way through a block, or read as cycles', () => {
  for (const loop of [true, false]) for (const enabled of [true, false]) {
    same(`a recording, loop ${loop}, second oscillator ${enabled}`, { ...strings, engine: 'sample', sample: { ...strings.sample, loop, loopStart: 0.2, loopEnd: 0.8 }, oscillator2: { ...strings.oscillator2, enabled } }, RECORDING);
  }
  same('cycles', { ...strings, engine: 'sample', sample: { ...strings.sample, loop: true, scan: 20, fade: 0.5 } }, CYCLES);
});

test('and every kit, with what it sends to the delay and the reverb', () => {
  for (const kit of DRUM_KITS) {
    const render = (block: number) => {
      const core = new DrumCore(SR), mixes = Array.from({ length: 6 }, () => new Float32Array(FRAMES));
      DRUM_INSTRUMENTS.forEach((instrument, n) => [0.001, 0.0613, 0.2007].forEach(time => core.trigger({ instrument, time: time + n * 0.0071, velocity: 0.5 + n * 0.05, kitId: kit.id, settings: { volume: 0.7, tone: 0.5, extra: 0.4, pan: n / 8 - 0.5, delaySend: n / 8, reverbSend: 1 - n / 8 } } as never)));
      for (let at = 0; at < FRAMES; at += block) { const [l, r, dl, dr, vl, vr] = mixes.map(mix => mix.subarray(at, at + block)); core.process(l, r, [dl, dr], [vl, vr]); }
      return mixes;
    };
    const blocks = render(128), singles = render(1);
    assert.ok(blocks[0].some(value => Math.abs(value) > 0.01), `${kit.name} sounds`);
    blocks.forEach((mix, n) => assert.equal(mix.findIndex((value, at) => value !== singles[n][at]), -1, `${kit.name}, mix ${n}`));
  }
});
