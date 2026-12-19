import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSynthParameters, type LanesWorkletEvent } from '@discobot/engine';
import { LaneHost } from '../../engine/src/synth/LaneHost.ts';
import { SynthCore } from '../../engine/src/synth/SynthCore.ts';
import { toVoiceParams } from '../../engine/src/synth/voiceParams.ts';

const SR = 48000, BLOCK = 128;
const sound = () => {
  const params = createDefaultSynthParameters();
  return toVoiceParams({ ...params, voiceMode: 'poly', ampEnvelope: { ...params.ampEnvelope, attack: 0.005, sustain: 0.8, release: 3 } } as typeof params, 120);
};
const CHORD = ['C3', 'E3', 'G3', 'B3'], NEXT = ['D3', 'F3', 'A3', 'C4'];
// A chord let go with a long end, and another held over it.
const overlapped = (core: SynthCore) => {
  core.setParams(sound());
  CHORD.forEach((note, id) => core.noteOn({ note, velocity: 0.9, id }));
  run(core, 40);
  CHORD.forEach((note, id) => core.noteOff(note, id));
  NEXT.forEach((note, id) => core.noteOn({ note, velocity: 0.9, id: id + 10 }));
};
const run = (core: SynthCore, blocks: number) => {
  const out = new Float32Array(blocks * BLOCK), side = new Float32Array(BLOCK);
  for (let block = 0; block < blocks; block++) core.process(out.subarray(block * BLOCK, (block + 1) * BLOCK), side);
  return out;
};
const held = (core: SynthCore) => core.voices.filter(voice => voice.active && voice.amp.stage !== 'release').map(voice => voice.note).sort();

test('with a limit the ends of let-go notes are cut, and a held note never is', () => {
  const core = new SynthCore(SR);
  overlapped(core);
  run(core, 10);
  assert.equal(core.sounding, 8, 'four held and four ringing on');
  core.setTailLimit(6);
  run(core, 60);
  assert.equal(core.voices.filter(voice => voice.active).length, 6);
  core.setTailLimit(3);
  run(core, 60);
  assert.deepEqual(held(core), [...NEXT].sort(), 'the held chord is whole, though it is over the limit');
  assert.equal(core.voices.filter(voice => voice.active).length, 4);
});

test('a cut end fades and does not click', () => {
  const step = (limit: number) => {
    const core = new SynthCore(SR);
    overlapped(core);
    run(core, 40);
    core.setTailLimit(limit);
    const out = run(core, 60);
    let most = 0;
    for (let index = 1; index < out.length; index++) most = Math.max(most, Math.abs(out[index] - out[index - 1]));
    return most;
  };
  assert.ok(step(3) <= step(Infinity) * 1.1, 'no jump that was not in the sound already');
});

test('a limit that is never reached changes not one sample', () => {
  const plain = new SynthCore(SR), limited = new SynthCore(SR);
  limited.setTailLimit(6);
  for (const core of [plain, limited]) { core.setParams(sound()); CHORD.forEach((note, id) => core.noteOn({ note, velocity: 0.9, id })); }
  assert.deepEqual(run(limited, 100), run(plain, 100));
});

const busyHost = () => {
  const events: LanesWorkletEvent[] = [];
  const host = new LaneHost(SR, 5, event => events.push(event));
  host.receive({ lane: 1, message: { type: 'params', params: sound() } });
  const outputs = Array.from({ length: 5 }, () => [new Float32Array(BLOCK), new Float32Array(BLOCK)]);
  let frame = 0, id = 0;
  // A second of chords overlapping their ends, each block said to have taken this long.
  const second = (milliseconds: number, playing = true) => {
    for (let block = 0; block < 375; block++) {
      if (playing && block % 60 === 0) (block % 120 ? NEXT : CHORD).forEach(note => host.receive({ lane: 1, message: { type: 'noteOn', note, velocity: 0.9, id: ++id, duration: 0.1 } }));
      host.process(frame, outputs);
      frame += BLOCK;
      host.watch(milliseconds, BLOCK);
    }
  };
  return { events, second };
};

test('the watchdog cuts ends short only when blocks run late, and lets them ring again after a calm while', () => {
  const { events, second } = busyHost();
  for (let index = 0; index < 5; index++) second(1);
  assert.deepEqual(events, [], 'a device that keeps up is left alone');
  second(1.6);
  assert.deepEqual(events, [{ type: 'tails', short: true }]);
  for (let index = 0; index < 7; index++) second(0.5);
  assert.equal(events.length, 1, 'not yet');
  second(0.5);
  assert.deepEqual(events.at(-1), { type: 'tails', short: false });
  // Too soon, as it turns out: the next while is twice as long.
  second(1.6);
  for (let index = 0; index < 15; index++) second(0.5);
  assert.deepEqual(events.at(-1), { type: 'tails', short: true });
  second(0.5);
  assert.deepEqual(events.at(-1), { type: 'tails', short: false });
});

test('nothing is said to be cut when there are no ends to cut', () => {
  const { events, second } = busyHost();
  second(2.5, false);
  assert.deepEqual(events, []);
});
