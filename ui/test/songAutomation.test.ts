// Automation laid along the song (docs/PROJECT_AUTOMATION_PLAN.md, stage 6): the checks, the value at a tick,
// what is stored and carried, that live playback and a Song WAV read the same values, that a project without
// envelopes renders as before, and the controller messages in a Song MIDI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSynthParameters, toVoiceParams } from '../../engine/src/synth/voiceParams.ts';
import { SynthCore } from '../../engine/src/synth/SynthCore.ts';
import { AUTOMATABLE, automationChange, stepSends, stepVoiceParams } from '../src/services/automation.ts';
import { FX_AUTOMATABLE, fxStepValues, fxTimeline } from '../src/services/fxAutomation.ts';
import { LANE_PARAMS } from '../src/services/paramTargets.ts';
import { barTimes } from '../src/services/patternLength.ts';
import { createMemoryLibrary } from '../src/services/projectLibrary.ts';
import {
  MAX_ENVELOPES, MAX_POINTS, fxEnvelopeValues, laneEnvelopeValues, parseTarget, sanitizeSongAutomation, songAutomationAt, songFxOf, songLaneOf, targetLabel, valueAtUnit, withoutLaneEnvelopes,
  type SongAutomation,
} from '../src/services/songAutomation.ts';
import { renderSynthBars, sendTimeline } from '../src/services/wavExport.ts';
import { createMidiFile } from '../src/utils/midiExport.ts';
import { DRUM_INSTRUMENTS } from '../src/services/drumKits.ts';
import { ok, setup } from './helpers/store.ts';
import type { DrumState, EffectsLoopState, Pattern, SequencerStep, SynthParameters } from '../src/types.ts';

const id = (count: number) => `00000000-0000-4000-8000-${String(count).padStart(12, '0')}`;
const envelope = (count: number, target: string, points: Array<[number, number]>) => ({ id: id(count), target, points: points.map(([tick, value]) => ({ tick, value })) });
const SR = 44100;
const off = (): SequencerStep => ({ active: false, velocity: 0.7 });
const on = (note: string, extra: Partial<SequencerStep> = {}): SequencerStep => ({ active: true, note, velocity: 0.8, ...extra });
const steps = (count: number, notes: Record<number, SequencerStep> = {}) => Array.from({ length: count }, (_, index) => notes[index] ?? off());

test('targets are a lane parameter on a lane that exists, or an effects knob, and nothing else', () => {
  assert.deepEqual(parseTarget('lane:2:cutoff', [1, 2])?.key, 'cutoff');
  assert.equal(parseTarget('lane:2:cutoff', [1]), null, 'a lane that is not there');
  assert.equal(parseTarget('lane:2:cutoff')?.kind, 'lane', 'without a list of lanes any lane number counts');
  assert.equal(parseTarget('fx:delay.mix')?.kind, 'fx');
  for (const bad of ['fx:delay.time', 'fx:', 'lane:1:arpGate', 'lane:1:duck', 'lane:1:macro1', 'lane:0:cutoff', 'lane:x:cutoff', 'lane:1', 'lane:1:cutoff:extra', 'drum:kick:volume', 'tempo', '', 3, null, undefined, {}]) {
    assert.equal(parseTarget(bad, [1, 2, 3, 4, 5]), null, String(bad));
  }
  for (const key of AUTOMATABLE) assert.ok(parseTarget(`lane:1:${key}`), key);
  for (const key of FX_AUTOMATABLE) assert.ok(parseTarget(`fx:${key}`), key);
});

test('envelopes are kept only as ids, targets and points that can be, and no more than eight', () => {
  const kept = sanitizeSongAutomation([
    envelope(1, 'lane:1:cutoff', [[64, 1000], [0, 99999], [0, 500], [8.4, 5]]),
    { ...envelope(2, 'lane:1:cutoff', [[0, 1]]) },
    envelope(3, 'lane:4:cutoff', [[0, 1]]),
    envelope(4, 'fx:delay.mix', [[0, 2], [4, -1]]),
    { id: 'abc', target: 'fx:reverb.mix', points: [] },
    { id: id(1), target: 'fx:reverb.mix', points: [] },
    { id: id(5), target: 'fx:bogus', points: [] },
    null, 7, 'x',
    { id: id(6), target: 'lane:1:detune', points: [{ tick: 0, value: 12.6 }, { tick: 'x', value: 1 }, { tick: 8, value: NaN }, null] },
  ], [1, 2, 3])!;
  assert.deepEqual(kept.map(entry => entry.target), ['lane:1:cutoff', 'fx:delay.mix', 'lane:1:detune'], 'a second envelope for a target, an absent lane, a bad id, a taken id and an unknown knob are dropped');
  assert.deepEqual(kept[0].points, [{ tick: 0, value: 500 }, { tick: 8, value: 20 }, { tick: 64, value: 1000 }], 'in order, one to a tick, held to the range');
  assert.deepEqual(kept[1].points, [{ tick: 0, value: 1 }, { tick: 4, value: 0 }]);
  assert.deepEqual(kept[2].points, [{ tick: 0, value: 13 }], 'a whole-number parameter is rounded');
  for (const bad of [null, undefined, 3, 'x', {}, [], [null], [{}]]) assert.equal(sanitizeSongAutomation(bad, [1]), undefined);

  const many = sanitizeSongAutomation(FX_AUTOMATABLE.concat(AUTOMATABLE.slice(0, 5)).map((key, count) => envelope(count + 1, FX_AUTOMATABLE.includes(key) ? `fx:${key}` : `lane:1:${key}`, [])), [1])!;
  assert.equal(many.length, MAX_ENVELOPES);
  const long = sanitizeSongAutomation([envelope(1, 'fx:delay.mix', Array.from({ length: 400 }, (_, tick) => [tick * 2, .5] as [number, number]))], [1])!;
  assert.equal(long[0].points.length, MAX_POINTS);
  const far = sanitizeSongAutomation([envelope(1, 'fx:delay.mix', [[-50, .1], [1e12, .2]])], [1])!;
  assert.deepEqual(far[0].points.map(point => point.tick), [0, 10_000_000]);
});

test('an envelope says its first value before it, its last after it, and a straight line between', () => {
  const line = envelope(1, 'lane:1:pan', [[8, -1], [24, 1]]);
  assert.equal(songAutomationAt(line, 0), -1);
  assert.equal(songAutomationAt(line, 8), -1);
  assert.equal(songAutomationAt(line, 16), 0);
  assert.equal(songAutomationAt(line, 20), .5);
  assert.equal(songAutomationAt(line, 24), 1);
  assert.equal(songAutomationAt(line, 9999), 1);
  assert.equal(songAutomationAt(envelope(2, 'lane:1:pan', []), 5), null, 'an envelope with no points says nothing');
  assert.equal(songAutomationAt(envelope(3, 'lane:1:pan', [[10, .3]]), 0), .3, 'one point is a constant');
  assert.equal(songAutomationAt(envelope(4, 'lane:1:detune', [[0, 0], [10, 5]]), 1), 1, 'a whole-number parameter is rounded');
  assert.equal(valueAtUnit(LANE_PARAMS.cutoff, 0), 20);
  assert.equal(valueAtUnit(LANE_PARAMS.cutoff, 1), 20000);
  assert.ok(Math.abs(valueAtUnit(LANE_PARAMS.cutoff, .5) - Math.sqrt(20 * 20000)) < 1e-6, 'a frequency is spread by ratio');
  assert.equal(valueAtUnit(LANE_PARAMS.level, 5), 2);
});

test('the values are read once a sixteenth, by lane and for the effects', () => {
  const song: SongAutomation = [envelope(1, 'lane:1:pan', [[0, -1], [32, 1]]), envelope(2, 'lane:2:cutoff', [[0, 100]]), envelope(3, 'fx:delay.mix', [[0, 0], [32, 1]]), envelope(4, 'lane:1:resonance', [])];
  assert.deepEqual(laneEnvelopeValues(song, 1, 16), { pan: 0 });
  assert.deepEqual(laneEnvelopeValues(song, 1, 17), { pan: 0 }, 'the odd tick is held to its sixteenth');
  assert.deepEqual(laneEnvelopeValues(song, 2, 0), { cutoff: 100 });
  assert.deepEqual(laneEnvelopeValues(song, 3, 0), {});
  assert.deepEqual(laneEnvelopeValues(undefined, 1, 0), {});
  assert.deepEqual(fxEnvelopeValues(song, 8), { 'delay.mix': .25 });
  assert.equal(targetLabel('lane:2:cutoff'), 'Synth 2 Cutoff');
  assert.equal(targetLabel('lane:2:cutoff', { 2: 'Bass' }), 'Bass Cutoff');
  assert.equal(targetLabel('fx:delay.mix'), 'Delay mix');
  assert.deepEqual(withoutLaneEnvelopes(song, 1)!.map(entry => entry.target), ['lane:2:cutoff', 'fx:delay.mix']);
  assert.equal(withoutLaneEnvelopes([song[0]], 1), undefined);
});

test('a project stores none until one is added, loads from before there were any, bounds what a file says, and undoes', async () => {
  const service = setup();
  await service.openLibrary(createMemoryLibrary());
  const file = JSON.parse(JSON.stringify(service.exportProject()));
  assert.equal('songAutomation' in file.project, false, 'a project that never used them stores nothing');
  const made = ok(service.addSongAutomation('lane:1:cutoff')).songAutomation[0].id;
  // Edits made in one turn are one undo step; a person draws the line later.
  await new Promise(resolve => setTimeout(resolve, 0));
  ok(service.changeSongAutomation(made, { points: [{ tick: 0, value: 400 }, { tick: 64, value: 4000 }] }));
  const withEnvelope = JSON.parse(JSON.stringify(service.exportProject()));
  assert.deepEqual(withEnvelope.project.songAutomation[0].points.length, 2);
  assert.ok(service.undo(), 'the points go');
  assert.deepEqual(service.snapshot().songAutomation[0].points, []);
  assert.ok(service.undo(), 'and the envelope');
  assert.equal('songAutomation' in service.snapshot(), false);
  assert.ok(service.redo());
  assert.equal(service.snapshot().songAutomation[0].target, 'lane:1:cutoff');

  const older = JSON.parse(JSON.stringify(withEnvelope));
  delete older.project.songAutomation;
  const result = await service.importProject(older);
  assert.equal(result.ok, true, 'a file from before there was song automation opens, and is not reported damaged');
  assert.equal('songAutomation' in service.snapshot(), false);
  assert.ok(!(result as { repaired?: boolean }).repaired);

  const hostile = JSON.parse(JSON.stringify(withEnvelope));
  hostile.project.songAutomation = [...hostile.project.songAutomation, { id: 'x', target: 'lane:1:resonance', points: [] }, { id: id(9), target: 'lane:5:cutoff', points: [] }, { id: id(8), target: 'fx:delay.mix', points: [{ tick: -4, value: 50 }, { tick: 2.6, value: -3 }] }];
  assert.equal((await service.importProject(hostile)).ok, true);
  const kept = service.snapshot().songAutomation;
  assert.deepEqual(kept.map((entry: { target: string }) => entry.target), ['lane:1:cutoff', 'fx:delay.mix']);
  assert.deepEqual(kept[1].points, [{ tick: 0, value: 1 }, { tick: 3, value: 0 }]);
});

// What each way of playing is sent, step by step, for a lane held on a note through two bars of 4/4.
const saw = (): SynthParameters => {
  const sound = createDefaultSynthParameters();
  sound.oscillator.type = 'sawtooth';
  sound.filter = { ...sound.filter, type: 'lowpass', frequency: 400, q: 0.7, envAmount: 0 };
  sound.envelope = { attack: 0.001, decay: 0.05, sustain: 1, release: 0.01 };
  sound.effects.reverb.wet = 0; sound.effects.delay.wet = 0;
  return sound;
};
const brightness = (samples: Float32Array) => samples.reduce((sum, value, index) => sum + (index ? (value - samples[index - 1]) ** 2 : 0), 0) / samples.reduce((sum, value) => sum + value * value, 1e-30);

test('a Song WAV sends the voice what live playback sends, step by step, and a lane without an envelope is bit for bit as before', () => {
  const sound = saw(), tempo = 120, barFrames = SR * 2;
  const held = steps(16, { 0: on('C2', { length: 16 }) });
  const song: SongAutomation = [envelope(1, 'lane:1:cutoff', [[0, 400], [60, 8000]]), envelope(2, 'lane:2:cutoff', [[0, 20000]])];
  const signatures = [undefined, undefined];
  const plain = renderSynthBars([held, held], sound, tempo, barFrames * 2, SR, 2)[0];
  assert.deepEqual(renderSynthBars([held, held], sound, tempo, barFrames * 2, SR, 2, null, undefined, [], 0, 16, [], undefined, [], songLaneOf(undefined, 1, signatures))[0], plain, 'no envelopes');
  assert.equal(songLaneOf(song, 3, signatures), undefined, 'a lane with no envelope has nothing');
  assert.deepEqual(renderSynthBars([held, held], sound, tempo, barFrames * 2, SR, 2, null, undefined, [], 0, 16, [], undefined, [], songLaneOf(song, 3, signatures))[0], plain, 'an envelope for another lane leaves this one alone');

  const sent: Array<[unknown, number | undefined]> = [];
  const setParams = SynthCore.prototype.setParams;
  SynthCore.prototype.setParams = function (update, time) { if (time !== undefined) sent.push([update, time]); return setParams.call(this, update, time); };
  let swept: Float32Array;
  try { swept = renderSynthBars([held, held], sound, tempo, barFrames * 2, SR, 2, null, undefined, [], 0, 16, [], undefined, [], songLaneOf(song, 1, signatures))[0]; } finally { SynthCore.prototype.setParams = setParams; }
  assert.notDeepEqual(swept, plain);
  const stepSeconds = 2 / 16, early = brightness(swept.subarray(1500, SR * 0.1)), late = brightness(swept.subarray(barFrames * 2 - SR * 0.1, barFrames * 2 - 1500));
  assert.ok(late > early * 5, `the filter has opened by the end of the song: ${early} to ${late}`);

  // What the scheduler hands the voice: every sixteenth, from the song's own tick, in song mode.
  const live: Array<[unknown, number]> = [];
  let before: ReturnType<typeof stepVoiceParams> = null;
  for (let step = 0; step < 32; step++) {
    const now = stepVoiceParams(sound, undefined, step % 16, tempo, laneEnvelopeValues(song, 1, step * 2)), change = automationChange(before, now, toVoiceParams(sound, tempo));
    if (change) live.push([change, step * stepSeconds]);
    before = now;
  }
  assert.deepEqual(sent, live);
  assert.equal(sent.length, 32);
  assert.deepEqual(sent[0], [{ filterFreq: 400 }, 0]);
  assert.deepEqual(sent[30], [{ filterFreq: 8000 }, 30 * stepSeconds]);
});

test('an envelope replaces the scene\'s automation of the same parameter and the lane\'s own setting, and leaves the others', () => {
  const sound = saw();
  const own = stepVoiceParams(sound, { cutoff: [900, 900], resonance: [5, 5] }, 0, 120, { cutoff: 2500 });
  assert.equal(own!.filterFreq, 2500, 'the envelope wins over the pattern');
  assert.equal(own!.filterQ, toVoiceParams({ ...sound, filter: { ...sound.filter, q: 5 } }, 120).filterQ, 'what it does not name is the pattern\'s');
  const sends = stepSends(sound, { auxASend: [.9] }, 0, { auxASend: .1 });
  assert.equal(sends!.auxA, .1);
});

test('the sends an envelope names are moved by the export where the scheduler moves them', () => {
  const sound = createDefaultSynthParameters();
  const song: SongAutomation = [envelope(1, 'lane:1:reverbSend', [[0, 0], [32, 1]])];
  const bar = steps(4), signatures = [undefined, undefined];
  const timeline = sendTimeline([bar, bar], sound, [undefined, undefined], [{ start: 0, duration: 2 }, { start: 2, duration: 2 }], [], [], songLaneOf(song, 1, signatures));
  assert.deepEqual(timeline.map(entry => entry.time), [0, .5, 1, 1.5, 2, 2.5, 3, 3.5]);
  const live = Array.from({ length: 8 }, (_, step) => stepSends(sound, undefined, step % 4, laneEnvelopeValues(song, 1, step * 8))!.reverb);
  assert.deepEqual(timeline.map(entry => entry.sends.reverb), live);
  assert.equal(timeline[0].sends.reverb, 0);
  assert.ok(timeline[7].sends.reverb > .8);
  assert.deepEqual(sendTimeline([bar], sound, [undefined], [{ start: 0, duration: 2 }], [], [], songLaneOf([envelope(1, 'lane:1:cutoff', [[0, 100]])], 1, [undefined])), [], 'nothing is sent where no send is named');
});

const loop: EffectsLoopState = {
  enabled: true, returns: { synth: .8, drums: .7 }, drive: { enabled: false, amount: .2, tone: .6 },
  phaser: { enabled: false, rate: .5, depth: .4, feedback: .2, mix: .2 },
  delay: { enabled: true, time: .2, feedback: .3, mix: .3 }, reverb: { enabled: true, decay: 2, mix: .4 },
};

test('the effects timeline carries the envelopes\' values, as live playback hands them, and without envelopes is what it was', () => {
  const song: SongAutomation = [envelope(1, 'fx:delay.mix', [[0, 0], [64, 1]]), envelope(2, 'fx:reverb.mix', [[0, .9]])];
  const times = barTimes([undefined, undefined], 2);
  const none = fxTimeline([undefined, undefined], [16, 16], times, loop);
  assert.deepEqual(none, []);
  assert.deepEqual(fxTimeline([undefined, undefined], [16, 16], times, loop, [], songFxOf(undefined, [undefined, undefined])), none, 'no envelopes: the timeline as it was');
  const timeline = fxTimeline([undefined, undefined], [16, 16], times, loop, [], songFxOf(song, [undefined, undefined]));
  assert.equal(timeline.length, 32);
  assert.deepEqual(timeline.map(entry => entry.time), Array.from({ length: 32 }, (_, step) => step * 2 / 16));
  const live = Array.from({ length: 32 }, (_, step) => ({ ...fxStepValues(undefined, step % 16, loop), ...fxEnvelopeValues(song, step * 2) }));
  assert.deepEqual(timeline.map(entry => entry.values), live);
  assert.equal(timeline[0].values['delay.mix'], 0);
  assert.equal(timeline[31].values['delay.mix'], 62 / 64);
  // Under a scene's own automation of the same knob, the envelope wins and the scene's other knobs stay.
  const scene = { 'delay.mix': Array<number | null>(16).fill(.5), 'eq.low': Array<number | null>(16).fill(3) };
  const mixed = fxTimeline([scene, scene], [16, 16], times, loop, [], songFxOf(song, [undefined, undefined]));
  assert.deepEqual(mixed.map(entry => entry.values['delay.mix']), timeline.map(entry => entry.values['delay.mix']));
  assert.ok(mixed.every(entry => entry.values['eq.low'] === 3));
});

test('a Song MIDI writes a lane\'s envelope as controller messages where its value changes, in place of the scenes\' automation of it', () => {
  const drums = Object.fromEntries(DRUM_INSTRUMENTS.map(instrument => [instrument, { steps: Array(16).fill(false), stepVelocities: Array(16).fill(1), muted: false, solo: false, settings: { volume: 1, tone: .5, extra: .5 } }])) as DrumState;
  const pattern = { id: 'p', name: 'Lead', tempo: 120, steps: steps(16, { 0: on('C3') }) } as Pattern;
  const bar = { name: 'A', lanes: { 1: steps(16, { 0: on('C3') }) }, drumState: drums, laneAutomation: { 1: { cutoff: Array<number | null>(16).fill(20000) } } };
  const payload = { tempo: 120, drumState: drums, drumMasterVolume: 1, synthLanes: [{ id: 1, pattern, muted: false, solo: false }], bars: [bar, bar] };
  const messages = (bytes: Uint8Array) => {
    const found: Array<[number, number]> = [];
    let at = 14;
    while (at < bytes.length) {
      const end = at + 8 + ((bytes[at + 4] << 24) | (bytes[at + 5] << 16) | (bytes[at + 6] << 8) | bytes[at + 7]);
      at += 8;
      let tick = 0, status = 0;
      while (at < end) {
        let delta = 0, byte;
        do { byte = bytes[at++]; delta = (delta << 7) | (byte & 0x7f); } while (byte & 0x80);
        tick += delta;
        if (bytes[at] === 0xff) { at += 2; let length = 0; do { byte = bytes[at++]; length = (length << 7) | (byte & 0x7f); } while (byte & 0x80); at += length; continue; }
        if (bytes[at] & 0x80) status = bytes[at++];
        const a = bytes[at++], b = (status & 0xf0) === 0xc0 || (status & 0xf0) === 0xd0 ? 0 : bytes[at++];
        if ((status & 0xf0) === 0xb0 && a === 74) found.push([tick, b]);
      }
    }
    return found;
  };
  const scenes = messages(createMidiFile(payload));
  assert.deepEqual(scenes, [[0, 127]], 'the scenes\' automation, with no envelope');
  const song = messages(createMidiFile({ ...payload, songAutomation: [envelope(1, 'lane:1:cutoff', [[0, 20], [32, 20000]])] }));
  assert.equal(song[0][0], 0);
  assert.equal(song[0][1], 0, 'the envelope\'s value, not the scene\'s');
  assert.ok(song.length > 8 && song.every(([tick], index) => index === 0 || tick > song[index - 1][0]), 'a message each sixteenth the value changes');
  assert.equal(song[song.length - 1][1], 127, 'it reaches the top');
  assert.ok(song[song.length - 1][0] <= 1920, 'by the start of the second bar');
  const withoutBars = messages(createMidiFile({ tempo: 120, drumState: drums, drumMasterVolume: 1, synthLanes: [{ id: 1, pattern, muted: false, solo: false }], songAutomation: [envelope(1, 'lane:1:cutoff', [[0, 20]])] }));
  assert.deepEqual(withoutBars, [], 'a scene\'s MIDI has no envelopes');
});
