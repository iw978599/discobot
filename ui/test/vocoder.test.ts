import test from 'node:test';
import assert from 'node:assert/strict';
import { SynthCore, createDefaultSynthParameters, findWords } from '@discobot/engine';
import { toVoiceParams } from '../../engine/src/synth/voiceParams.ts';
import { sanitizeSynthParams } from '../src/services/projectSanitization.ts';
import { MAX_SPEECH_SECONDS, joinWords, readSpeechWav, wordsOf } from '../src/services/speech.ts';
import { encodeWav } from '../src/services/wavExport.ts';
import type { SynthParameters } from '../src/types.ts';

const RATE = 22050, SR = 48000;
const tone = (hz: number, seconds: number) => Float32Array.from({ length: Math.round(RATE * seconds) }, (_, i) => 0.8 * Math.sin(2 * Math.PI * hz * i / RATE));
// Two "words": a low one and a high one, as far apart as the words of typed speech.
const SPEECH = joinWords([{ data: tone(300, 0.3), rate: RATE }, { data: tone(2500, 0.3), rate: RATE }])!;

function sound(vocode?: 'phrase' | 'word' | 'run', more: Partial<SynthParameters> = {}): SynthParameters {
  const params = createDefaultSynthParameters();
  return { ...params, engine: 'sample', gain: 1, oscillator: { ...params.oscillator, type: 'sawtooth' }, envelope: { attack: 0.002, decay: 0.1, sustain: 1, release: 0.02 }, filter: { ...params.filter, frequency: 18000 }, sample: { root: 60, loop: false, ...(vocode ? { vocode } : {}) }, ...more } as SynthParameters;
}
function play(params: SynthParameters, notes: Array<[time: number, note: string, length: number]>, seconds: number, block = 128, speech: Float32Array | null = SPEECH.data) {
  const core = new SynthCore(SR);
  core.setParams(toVoiceParams(params) as never);
  if (speech) core.setSample({ data: speech, rate: RATE });
  for (const [time, note, duration] of notes) core.noteOn({ note, velocity: 1, time: time + 0.0001, duration });
  const out = new Float32Array(Math.round(seconds * SR)), other = new Float32Array(out.length);
  for (let at = 0; at < out.length; at += block) { core.frame = at; core.process(out.subarray(at, at + block), other.subarray(at, at + block)); }
  return out;
}
// How much of one pitch region there is in a stretch of the sound.
const around = (data: Float32Array, hz: number, from: number, to: number) => {
  let sum = 0, count = 0;
  for (let f = hz * 0.85; f <= hz * 1.15; f *= 1.01) {
    let re = 0, im = 0;
    for (let i = Math.round(from * SR); i < to * SR; i++) { re += data[i] * Math.cos(2 * Math.PI * f * i / SR); im += data[i] * Math.sin(2 * Math.PI * f * i / SR); }
    sum += Math.hypot(re, im); count++;
  }
  return sum / count;
};
const loud = (data: Float32Array, from: number, to: number) => Math.sqrt(data.subarray(Math.round(from * SR), Math.round(to * SR)).reduce((sum, value) => sum + value * value, 0) / ((to - from) * SR));
// Whether the low word or the high one is being said.
const saying = (data: Float32Array, from: number, to: number) => (around(data, 300, from, to) > around(data, 2500, from, to) ? 'low' : 'high');

test('words are found by the silence between them, and not by a stop inside one', () => {
  assert.equal(findWords(SPEECH.data, RATE).length, 2);
  const stop = new Float32Array([...tone(300, 0.1), ...new Float32Array(Math.round(RATE * 0.055)), ...tone(300, 0.1)]);
  assert.equal(findWords(stop, RATE).length, 1);
  assert.deepEqual(findWords(new Float32Array(1000), RATE), []);
});

test('the lane\'s oscillators say the words: silent with no note, silent with no speech, and shaped by it', () => {
  const said = play(sound('phrase'), [[0, 'C3', 0.7]], 1.2);
  assert.equal(saying(said, 0.05, 0.28), 'low');
  assert.equal(saying(said, 0.45, 0.68), 'high');
  assert.ok(loud(said, 0.05, 0.28) > 0.02, `it is loud enough: ${loud(said, 0.05, 0.28)}`);
  assert.ok(loud(said, 1.1, 1.2) < 1e-4, 'and stops with the note');
  assert.equal(play(sound('phrase'), [], 0.5).every(value => value === 0), true, 'the speech is never heard by itself');
  const before = loud(said, 0.05, 0.28), gap = loud(said, 0.36, 0.39);
  assert.ok(gap < before * 0.25, 'the gap between the words is a gap');
});

test('each note says it all, the next word, or lets the words go on', () => {
  const notes: Array<[number, string, number]> = [[0, 'C3', 0.25], [0.45, 'E3', 0.25], [0.9, 'G3', 0.25]];
  const heard = (mode: 'phrase' | 'word' | 'run') => { const out = play(sound(mode), notes, 1.3); return [0, 0.45, 0.9].map(at => saying(out, at + 0.05, at + 0.22)); };
  assert.deepEqual(heard('phrase'), ['low', 'low', 'low']);
  assert.deepEqual(heard('word'), ['low', 'high', 'low'], 'and round again');
  assert.deepEqual(heard('run'), ['low', 'high', 'low'], 'the second note comes in on the second word, and the third after the end');
  // A strummed chord takes one word between its notes.
  const strum = play(sound('word'), [[0, 'C3', 0.25], [0.03, 'E3', 0.25], [0.06, 'G3', 0.25], [0.45, 'C3', 0.25]], 0.8);
  assert.deepEqual([saying(strum, 0.08, 0.22), saying(strum, 0.5, 0.67)], ['low', 'high']);
});

test('stopping goes back to the first word', () => {
  const core = new SynthCore(SR), out = new Float32Array(SR / 4), other = new Float32Array(SR / 4);
  core.setParams(toVoiceParams(sound('word')) as never);
  core.setSample({ data: SPEECH.data, rate: RATE });
  for (const _ of [0, 1]) {
    core.noteOn({ note: 'C3', velocity: 1, duration: 0.2 });
    core.process(out, other);
    assert.equal(saying(out, 0.05, 0.2), 'low');
    core.allNotesOff();
    core.process(out, other);
  }
});

test('it sounds the same however the time is cut up, as an export and live playback cut it', () => {
  const notes: Array<[number, string, number]> = [[0, 'C3', 0.3], [0.35, 'D#3', 0.3]];
  const a = play(sound('word'), notes, 0.8, 128), b = play(sound('word'), notes, 0.8, 4096);
  assert.ok(a.every((value, index) => Math.abs(value - b[index]) < 1e-5));
});

test('without it a sample plays as it did, and with no recording the oscillators do', () => {
  const notes: Array<[number, string, number]> = [[0, 'C4', 0.3]];
  const plain = play(sound(), notes, 0.4), off = play(sound(undefined, { sample: { root: 60, loop: false, vocode: 'off' } }), notes, 0.4);
  assert.deepEqual(off, plain);
  assert.ok(loud(plain, 0.05, 0.25) > 0.02);
  assert.deepEqual(play(sound('phrase'), notes, 0.4, 128, null), play(sound('phrase', { engine: 'subtractive' }), notes, 0.4, 128, null));
});

test('only the three ways are kept in a project, and off is kept as nothing', () => {
  const kept = (vocode: unknown) => sanitizeSynthParams({ ...sound(), sample: { root: 60, loop: false, vocode } } as never, createDefaultSynthParameters()).sample as { vocode?: string };
  for (const mode of ['phrase', 'word', 'run']) assert.equal(kept(mode).vocode, mode);
  for (const bad of ['off', 'shout', 1, null, undefined, {}]) assert.equal('vocode' in kept(bad), false);
});

test('typed text is cut into words, and the words joined with the silence round each taken off', () => {
  assert.deepEqual(wordsOf('Hello, world! It’s 9 o\'clock -- don\'t <b>stop</b>'), ['Hello', 'world', 'It\'s', '9', 'o\'clock', 'don\'t', 'b', 'stop', 'b']);
  assert.deepEqual(wordsOf('-v --help'), ['v', 'help'], 'nothing typed can be taken for an instruction to the engine');
  assert.deepEqual(wordsOf('  ?! '), []);
  assert.ok(wordsOf('a'.repeat(500))[0].length <= 160);
  const padded = new Float32Array([...new Float32Array(3000), ...tone(300, 0.2), ...new Float32Array(3000)]);
  const joined = joinWords([{ data: padded, rate: RATE }, { data: padded, rate: RATE }])!;
  assert.ok(Math.abs(joined.data.length / RATE - 0.5) < 0.01, `${joined.data.length / RATE}`);
  assert.ok(Math.abs(Math.max(...joined.data) - 0.9) < 0.01);
  const long = joinWords(Array.from({ length: 30 }, () => ({ data: tone(300, 0.5), rate: RATE })))!;
  assert.ok(long.said < 30 && long.data.length / RATE <= MAX_SPEECH_SECONDS, 'what does not fit is left out, a word at a time');
  assert.equal(joinWords([{ data: new Float32Array(100), rate: RATE }]), null);
  const read = readSpeechWav(new Uint8Array(encodeWav([tone(300, 0.1)], RATE)))!;
  assert.deepEqual([read.rate, read.data.length], [RATE, Math.round(RATE * 0.1)]);
  assert.equal(readSpeechWav(new Uint8Array(10)), null);
});
