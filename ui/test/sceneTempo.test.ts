// A tempo for each scene (roadmap 17): kept in a project, how long a song with one lasts, its bars'
// times in an export, its MIDI file's tempo, and the transport placing each tick at its scene's tempo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BrowserTransport, type TransportTick } from '../src/services/browserTransport.ts';
import { barTimes, sceneBar, timeInBar } from '../src/services/patternLength.ts';
import { barTickScales, passSecondsTo, passTicksAt, tempoAtTick } from '../src/services/tempoRamp.ts';
import { songSecondsAt, songTickAt } from '../src/services/clipTiming.ts';
import { songRows, songSeconds } from '../src/services/songPlayback.ts';
import { arrangementWholes } from '../src/services/wavExport.ts';
import { createMidiFile } from '../src/utils/midiExport.ts';
import { ok, setup } from './helpers/store.ts';
import type { Song } from '../src/types.ts';

test('a scene keeps a tempo of its own in a project file, a tempo that is not one is dropped, and an old project has none', () => {
  const service = setup();
  const scene = service.openSceneId();
  ok(service.setSceneTempo(scene, 84));
  const file = service.exportProject() as { project: { scenes: Array<Record<string, unknown>> } };
  const read = service.readProjectFile(file);
  assert.ok(read.ok);
  if (read.ok) assert.equal(read.project.scenes[0].tempo, 84);
  for (const hostile of [10, 9000, 'fast', null, Number.NaN]) {
    const bad = structuredClone(file);
    bad.project.scenes[0].tempo = hostile;
    const back = service.readProjectFile(bad);
    assert.ok(back.ok && !('tempo' in back.project.scenes[0]), `${String(hostile)} is not a tempo`);
  }
  const old = structuredClone(file);
  delete old.project.scenes[0].tempo;
  const opened = service.readProjectFile(old);
  assert.ok(opened.ok && !('tempo' in opened.project.scenes[0]), 'a project from before plays at its own tempo');
});

test('a song lasts as long as each scene at its own tempo, and with none as it always did', () => {
  const song: Song = { entries: [{ sceneId: 'verse', repeats: 2 }, { sceneId: 'break', repeats: 1 }], loop: false };
  const tempoOf = (id: string) => (id === 'break' ? { tempo: 60 } : undefined);
  // Two bars at 120 (two seconds each), then one at 60 (four seconds).
  assert.equal(songSeconds(song, () => 1, 120), 6);
  assert.equal(songSeconds(song, () => 1, 120, undefined, tempoOf), 8);
  assert.deepEqual(songRows(song, () => 1, 120, undefined, tempoOf).map(row => [row.startSeconds, row.seconds]), [[0, 4], [4, 4]]);
});

test('a bar at a scene\'s own tempo is stretched in an export, and bars without are timed exactly as before', () => {
  assert.deepEqual(barTimes([undefined, undefined], 2), [{ start: 0, duration: 2 }, { start: 2, duration: 2 }]);
  assert.deepEqual(barTimes([undefined, undefined, undefined], 2, [1, 2, 1]), [{ start: 0, duration: 2 }, { start: 2, duration: 4 }, { start: 6, duration: 2 }]);
  const scene = (tempo?: number) => ({ id: 's', name: 'S', lanes: {}, drums: {} as never, ...(tempo ? { tempo } : {}) });
  assert.equal(arrangementWholes({ tempo: 120, bars: [scene(), scene()] }), 2);
  assert.equal(arrangementWholes({ tempo: 120, bars: [scene(), scene(60)] }), 3, 'a bar at half the tempo lasts two');
});

test('a MIDI file has the tempo at the start and again where a scene plays at another', () => {
  const bar = (name: string, tempo?: number) => ({ name, lanes: {}, drumState: {} as never, ...(tempo ? { tempo } : {}) });
  const tempoEvents = (bytes: Uint8Array) => {
    const found: number[] = [];
    for (let i = 0; i + 5 < bytes.length; i++) if (bytes[i] === 0xff && bytes[i + 1] === 0x51 && bytes[i + 2] === 0x03) found.push(Math.round(60000000 / ((bytes[i + 3] << 16) | (bytes[i + 4] << 8) | bytes[i + 5])));
    return found;
  };
  const base = { tempo: 120, synthLanes: [], drumState: {} as never, drumSwing: 0, drumMasterVolume: 1 };
  assert.deepEqual(tempoEvents(createMidiFile({ ...base, bars: [bar('A'), bar('A')] })), [120]);
  assert.deepEqual(tempoEvents(createMidiFile({ ...base, bars: [bar('A'), bar('B', 90), bar('B', 90), bar('A')] })), [120, 90, 120]);
  assert.deepEqual(tempoEvents(createMidiFile({ ...base, bars: [bar('B', 90), bar('A')] })), [90, 120], 'the start is the first bar\'s');
});

test('the transport places each tick at the tempo of its own, so a scene with another starts on time', () => {
  let time = 0;
  const ticks: TransportTick[] = [];
  // Eight ticks (a beat) at 120, then 60.
  const transport = new BrowserTransport(() => time, tick => (tick < 8 ? 120 : 60), tick => ticks.push(tick));
  transport.start(0);
  for (let i = 1; i <= 100; i++) { time = i * 0.02; transport.pump(); }
  transport.stop();
  const gap = (index: number) => ticks[index + 1].time - ticks[index].time;
  assert.ok(Math.abs(gap(0) - 60 / 120 / 8) < 1e-9);
  assert.ok(Math.abs(ticks[8].time - 0.5) < 1e-9, 'the first tick at the new tempo comes a beat of the old one in');
  assert.ok(Math.abs(gap(8) - 60 / 60 / 8) < 1e-9);
  assert.equal(ticks[8].duration, 60 / 60 / 8);
});

// A tempo that moves through a scene (tempoTo, stage 5 of docs/PROJECT_AUTOMATION_PLAN.md).
test('a scene with a tempo to move to keeps it in a project file, and one that is not a tempo is dropped', () => {
  const service = setup();
  const scene = service.openSceneId();
  ok(service.setSceneTempo(scene, 100));
  ok(service.setSceneTempoTo(scene, 140));
  // Editing the open scene's steps keeps it: the open scene's slot is captured again.
  ok(service.setDrumStep('kick', 0, true));
  const file = service.exportProject() as { project: { scenes: Array<Record<string, unknown>> } };
  assert.equal(file.project.scenes[0].tempoTo, 140);
  const read = service.readProjectFile(file);
  assert.ok(read.ok && read.project.scenes[0].tempoTo === 140);
  for (const hostile of [10, 9000, 'fast', null]) {
    const bad = structuredClone(file);
    bad.project.scenes[0].tempoTo = hostile;
    const back = service.readProjectFile(bad);
    assert.ok(back.ok && !('tempoTo' in back.project.scenes[0]), `${String(hostile)} is not a tempo`);
  }
  ok(service.setSceneTempoTo(scene, undefined));
  assert.equal('tempoTo' in service.snapshot().scenes[0], false);
});

test('a moving tempo goes from the start tempo to the end tempo in even steps, one a sixteenth', () => {
  const pace = { tempo: 100, tempoTo: 130 };
  // One bar of 4/4: 32 ticks, 16 sixteenths.
  assert.equal(tempoAtTick(pace, 120, 0, 32), 100);
  assert.equal(tempoAtTick(pace, 120, 1, 32), 100, 'both ticks of a sixteenth share its tempo');
  assert.equal(tempoAtTick(pace, 120, 2, 32), 102);
  assert.equal(tempoAtTick(pace, 120, 31, 32), 130, 'the last sixteenth is at the end tempo');
  assert.equal(tempoAtTick({ tempoTo: 60 }, 120, 0, 32), 120, 'without a tempo of its own it starts at the project\'s');
  assert.equal(tempoAtTick({ tempo: 90 }, 120, 20, 32), 90, 'without an end it keeps one');
  // Seconds and ticks are each other's inverse.
  for (const ticks of [0, 1, 7.5, 20, 32]) assert.ok(Math.abs(passTicksAt(pace, 120, passSecondsTo(pace, 120, ticks, 32), 32) - ticks) < 1e-9, `tick ${ticks}`);
});

test('a song lasts as long as its moving scene\'s ticks, and the timeline finds its ticks again', () => {
  const song: Song = { entries: [{ sceneId: 'a', repeats: 2 }, { sceneId: 'b', repeats: 1 }], loop: false };
  const tempoOf = (id: string) => (id === 'b' ? { tempo: 60, tempoTo: 120 } : undefined);
  const ramp = passSecondsTo({ tempo: 60, tempoTo: 120 }, 120, 32, 32);
  assert.ok(ramp > 2 && ramp < 4, 'slower than 120 and faster than 60');
  assert.ok(Math.abs(songSeconds(song, () => 1, 120, undefined, tempoOf) - (4 + ramp)) < 1e-9);
  assert.ok(Math.abs(songRows(song, () => 1, 120, undefined, tempoOf)[1].seconds - ramp) < 1e-9);
  for (const tick of [0, 40, 64, 70, 95, 96, 120]) {
    const seconds = songSecondsAt(song, tick, () => 1, () => undefined, 120, tempoOf);
    assert.ok(Math.abs(songTickAt(song, seconds, () => 1, () => undefined, 120, tempoOf) - tick) < 1e-6, `tick ${tick}`);
  }
});

test('an export times each step of a moving scene as the transport does, and a scene without one exactly as before', () => {
  const scene = { id: 's', name: 'S', lanes: {}, drums: {} as never, tempo: 100, tempoTo: 140 };
  const bars = [sceneBar(scene as never, 0), sceneBar(scene as never, 1)];
  assert.deepEqual(bars.map(bar => bar.rampBar), [[0, 1], [0, 1]], 'a one-bar scene: each pass is its one bar');
  const two = { ...scene, laneBars: { 1: 2 }, lanes: { 1: Array.from({ length: 32 }, () => ({ active: false })) } };
  assert.deepEqual([sceneBar(two as never, 0).rampBar, sceneBar(two as never, 1).rampBar], [[0, 2], [1, 2]]);
  // The transport's tick lengths for one pass of the two-bar scene, against the export's.
  const transportTicks = Array.from({ length: 64 }, (_, tick) => 7.5 / tempoAtTick(two, 120, tick, 64));
  const exported = barTimes([undefined, undefined], 2, [], [barTickScales(two, 120, 0, 2, 32), barTickScales(two, 120, 1, 2, 32)]);
  const exportTicks = exported.flatMap(bar => bar.ticks!.slice(1).map((end, at) => end - bar.ticks![at]));
  transportTicks.forEach((seconds, tick) => assert.ok(Math.abs(seconds - exportTicks[tick]) < 1e-12, `tick ${tick}`));
  assert.ok(Math.abs(exported[1].start - exported[0].duration) < 1e-12, 'the second bar starts where the first ends');
  assert.ok(Math.abs(timeInBar(exported[0], 0.5) - (exported[0].start + exported[0].ticks![16])) < 1e-12, 'half way is sixteen ticks in');
  assert.deepEqual(barTimes([undefined, undefined], 2, [1, 2]), [{ start: 0, duration: 2 }, { start: 2, duration: 4 }], 'no moving bars: as before');
  const wholes = arrangementWholes({ tempo: 120, bars: [sceneBar(two as never, 0), sceneBar(two as never, 1)] });
  assert.ok(Math.abs(wholes * 2 - (exported[0].duration + exported[1].duration)) < 1e-9, 'its length in whole notes agrees');
});

test('a MIDI file has a tempo event wherever a moving scene\'s tempo changes', () => {
  const tempoEvents = (bytes: Uint8Array) => {
    const found: number[] = [];
    for (let i = 0; i + 5 < bytes.length; i++) if (bytes[i] === 0xff && bytes[i + 1] === 0x51 && bytes[i + 2] === 0x03) found.push(Math.round(60000000 / ((bytes[i + 3] << 16) | (bytes[i + 4] << 8) | bytes[i + 5])));
    return found;
  };
  const base = { tempo: 120, synthLanes: [], drumState: {} as never, drumSwing: 0, drumMasterVolume: 1 };
  const events = tempoEvents(createMidiFile({ ...base, bars: [{ name: 'A', lanes: {}, drumState: {} as never, tempo: 100, tempoTo: 115, rampBar: [0, 1] }, { name: 'B', lanes: {}, drumState: {} as never }] }));
  assert.deepEqual(events, [100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 120]);
});
