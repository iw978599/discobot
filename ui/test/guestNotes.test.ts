// A lane's notes played by a guest, or listened to (services/guestNotes): who may have what, what is
// sent and when, how it ends, and how the sound that comes back is put in an export.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGuestInputs, inputSources, leaveOutHanded } from '../src/services/guestInput.ts';
import { createGuestNotes, type GuestNoteEvent } from '../src/services/guestNotes.ts';
import { levelTimeline, mixLaneTake, stemParts, type ExportArrangement } from '../src/services/wavExport.ts';
import { guestUrl, sanitizeGuests } from '../src/services/guests.ts';
import { senderOrigin } from '../src/services/receiveSounds.ts';
import { DRUM_ROWS } from '../src/services/drumKits.ts';
import { LiveArp } from '../src/services/liveArp.ts';
import { createDefaultSynthParameters } from '@discobot/engine';

const lanes = [{ id: 1, model: 'Generic' }, { id: 2, model: 'Juno-60' }];
type Message = Record<string, any>;
const sent = () => new Promise<void>(resolve => setTimeout(resolve, 0));
const setup = (guests = ['a', 'b']) => {
  const inputs = createGuestInputs();
  inputs.setSources(inputSources(lanes));
  const notes = createGuestNotes(inputs);
  const heard: Record<string, Message[]> = {};
  for (const id of guests) { heard[id] = []; notes.join(id, `Guest ${id}`, 120, message => heard[id].push(message)); }
  const events = (id: string): GuestNoteEvent[] => heard[id].filter(message => message.type === 'notes').flatMap(message => message.events);
  return { inputs, notes, heard, events };
};
const play = (id: string) => ({ id, mode: 'play' }), listen = (id: string) => ({ id, mode: 'listen' });

test('a guest has the lanes it asks for, is answered every time, and gives back with an empty list', () => {
  const { notes, heard } = setup();
  assert.deepEqual(notes.select('a', [play('synth:1'), listen('drum:kick')]), [play('synth:1'), listen('drum:kick')]);
  assert.deepEqual(heard.a, [{ type: 'notesSelected', sources: [play('synth:1'), listen('drum:kick')] }]);
  assert.equal(notes.player('synth:1')?.guestName, 'Guest a');
  assert.deepEqual(notes.played(), ['synth:1']);
  notes.select('a', [play('synth:1'), listen('drum:kick')]);
  assert.equal(heard.a.length, 2, 'answered though nothing changed');
  assert.deepEqual(notes.select('a', []), []);
  assert.equal(notes.player('synth:1'), undefined);
});

test('what is not on offer, not a mode or not a list is ignored, and a drum is only ever listened to', () => {
  const { notes, heard } = setup();
  assert.deepEqual(notes.select('a', [play('synth:9'), { id: 'synth:1', mode: 'steal' }, null, 7, { mode: 'play' }, play('drums'), listen('drums')]), [listen('drums')]);
  for (const bad of [undefined, 'synth:1', { id: 'synth:1', mode: 'play' }]) assert.deepEqual(notes.select('a', bad), [listen('drums')], 'left as it was');
  assert.equal(heard.a.length, 4, 'and answered');
  const many = Array.from({ length: 5000 }, () => listen('synth:2'));
  assert.deepEqual(notes.select('a', [...many, listen('synth:1')]), [listen('synth:2')], 'a list no longer than the sources is read');
  assert.deepEqual(notes.select('nobody', [play('synth:1')]), [], 'a guest that does not list notes has none');
});

test('one guest plays a lane and whoever has it keeps it, while any number listen', () => {
  const { notes } = setup();
  notes.select('a', [play('synth:1')]);
  assert.deepEqual(notes.select('b', [play('synth:1'), listen('synth:1')]), [listen('synth:1')]);
  assert.equal(notes.player('synth:1')?.guestId, 'a');
  assert.equal(notes.plays('b', 'synth:1'), false, 'sound marked with a lane it only listens to is not its to send');
  assert.equal(notes.plays('a', 'synth:1'), true);
  assert.equal(notes.plays('a', 7), false);
});

test('a lane handed over as sound cannot be played, nor the reverse', () => {
  const { inputs, notes } = setup();
  inputs.select('b', 'Guest b', 'synth:1', 120);
  assert.deepEqual(notes.select('a', [play('synth:1'), play('synth:2')]), [play('synth:2')]);
  assert.deepEqual(notes.select('a', [listen('synth:1'), play('synth:2')]), [listen('synth:1'), play('synth:2')], 'listening takes nothing');
  assert.equal(inputs.select('b', 'Guest b', 'synth:2', 120), 'synth:1', 'it keeps the voice it had');
  inputs.release('b');
  assert.equal(inputs.select('b', 'Guest b', 'synth:2', 120), null);
});

test('a chord goes in one message, with MIDI numbers, its strength and when it is heard', async () => {
  const { notes, heard, events } = setup();
  notes.select('a', [play('synth:1')]);
  notes.select('b', [listen('synth:1')]);
  for (const name of ['C4', 'E4', 'G#4']) notes.note('synth:1', name, 0.5, 1000, 250);
  notes.note('synth:2', 'C4', 1, 1000, 250);
  await sent();
  assert.equal(heard.a.filter(message => message.type === 'notes').length, 1);
  assert.deepEqual(events('a').map(event => ({ ...event, id: 0 })), [60, 64, 68].map(note => ({ kind: 'note', id: 0, note, velocity: 0.5, wall: 1000, durationMs: 250 })));
  assert.equal(events('b').length, 3, 'the listener has its copy');
  assert.equal(new Set(events('a').map(event => event.id)).size, 3);
  notes.note('synth:1', 'C4', 0, 1000, 250);
  notes.note('synth:1', 'nonsense', 1, 1000, 250);
  await sent();
  assert.equal(events('a').length, 3, 'no silent or nameless note');
});

test('a key let go carries the id it was pressed with, and one pressed twice is let go first', async () => {
  const { notes, events } = setup();
  notes.select('a', [play('synth:1')]);
  notes.note('synth:1', 'C4', 1, 10);
  notes.note('synth:1', 'C4', 1, 20);
  notes.release('synth:1', 'C4', 30);
  notes.release('synth:1', 'C4', 40);
  await sent();
  const [first, off, second, last, ...more] = events('a');
  assert.deepEqual([first.kind, off.kind, second.kind, last.kind], ['on', 'off', 'on', 'off']);
  assert.equal(off.id, first.id);
  assert.equal(last.id, second.id);
  assert.deepEqual(more, []);
});

test('a drum hit goes to those listening to it and to the kit', async () => {
  const { notes, heard } = setup();
  notes.select('a', [listen('drum:kick')]);
  notes.select('b', [listen('drums')]);
  notes.drum('kick', 0.9, 5);
  notes.drum('snare', 0.9, 5);
  await sent();
  const drums = (id: string) => heard[id].filter(message => message.type === 'notes').flatMap(message => message.events.map((event: any) => `${message.source} ${event.drum}`));
  assert.deepEqual(drums('a'), ['drum:kick kick']);
  assert.deepEqual(drums('b'), ['drums kick', 'drums snare']);
});

test('stop goes to whoever holds it, after any notes before it, and leaves no key to let go', async () => {
  const { notes, heard, events } = setup();
  notes.select('a', [play('synth:1')]);
  notes.note('synth:1', 'C4', 1, 10);
  notes.stop('synth:1', 20);
  notes.release('synth:1', 'C4', 30);
  notes.stop('synth:2', 40);
  notes.stop(null, 50);
  await sent();
  assert.deepEqual(heard.a.map(message => message.type), ['notesSelected', 'notes', 'notesStop', 'notesStop']);
  assert.deepEqual(heard.a.slice(2), [{ type: 'notesStop', source: 'synth:1', wall: 20 }, { type: 'notesStop', source: null, wall: 50 }]);
  assert.equal(events('a').length, 1, 'stopping let the key go');
  assert.deepEqual(heard.b, [], 'a guest that holds nothing is told nothing');
});

test('a lane is offered, taken back, and free again once its guest has gone', async () => {
  const { notes, heard } = setup();
  notes.offer('a', 'synth:1');
  assert.deepEqual(heard.a, [{ type: 'offerNotes', source: 'synth:1' }]);
  assert.equal(notes.player('synth:1'), undefined, 'offering gives nothing until it is asked for');
  notes.select('a', [play('synth:1'), listen('drums')]);
  notes.offer('b', 'synth:1');
  assert.deepEqual(heard.b, [], 'a lane someone plays is not offered');
  notes.takeBack('synth:1');
  assert.equal(heard.a.at(-2)!.type, 'notesStop');
  assert.deepEqual(heard.a.at(-1), { type: 'notesSelected', sources: [listen('drums')] });
  notes.select('a', [play('synth:1')]);
  notes.leave('a');
  assert.equal(notes.player('synth:1'), undefined);
  assert.equal(notes.reachSeconds(), 0);
});

test('a lane that is removed is nobody\'s, and its guest is told', () => {
  const { inputs, notes, heard } = setup();
  notes.select('a', [play('synth:2'), listen('synth:1')]);
  inputs.setSources(inputSources(lanes.slice(0, 1)));
  assert.equal(notes.player('synth:2'), undefined);
  assert.deepEqual(heard.a.slice(-2).map(message => message.type), ['notesStop', 'notesSelected']);
  assert.deepEqual(heard.a.at(-1)!.sources, [listen('synth:1')]);
});

test('giving a lane up lets go of the keys held in it', async () => {
  const { notes, events } = setup();
  notes.select('a', [play('synth:1')]);
  notes.note('synth:1', 'C4', 1, 10);
  notes.select('a', []);
  await sent();
  assert.deepEqual(events('a').map(event => event.kind), ['on', 'off']);
});

test('the scheduler reaches far enough ahead, further when the guest is late, and not at all for nobody', () => {
  const { notes } = setup();
  assert.equal(notes.reachSeconds(), 0);
  notes.select('a', [listen('drums')]);
  assert.equal(notes.reachSeconds(), 0.24);
  notes.late('a', 30);
  notes.late('a', 'soon');
  notes.late('a', -1);
  assert.equal(notes.reachSeconds(), 0.29);
  notes.latencyRaised('a', 60);
  assert.equal(notes.reachSeconds(), 0.35);
  notes.late('a', 1e9);
  assert.equal(notes.reachSeconds(), 1);
});

test('Discobot\'s own guests are the only pages on its site that are let in', () => {
  const own = 'https://iw978599.github.io', rack = `${own}/discobot-rack/`;
  assert.equal(guestUrl(rack, own), rack);
  assert.equal(guestUrl(` ${rack}#patch `, own), rack);
  assert.equal(guestUrl(`${own}/discobot-mirrorball/`, own), `${own}/discobot-mirrorball/`);
  for (const page of ['struck', 'hollow']) assert.equal(guestUrl(`${own}/discobot-${page}/`, own), `${own}/discobot-${page}/`);
  for (const refused of [own, `${own}/`, `${own}/discobot/`, `${own}/discobot-rack`, `${own}/discobot-rack/other.html`, `${own}/discobot-rack/?x=1`, `${own}/discobot-rack/../discobot/`, `${own}/Discobot-Rack/`, `${own}/discobot-mirrorball`, `${own}/discobot-mirrorball/x`, 'http://iw978599.github.io/discobot-rack/']) {
    assert.equal(guestUrl(refused, own), null, refused);
  }
  assert.equal(senderOrigin(own, own), false, 'the bare site may still not send sounds');
  const id = '12345678-1234-4234-8234-123456789012';
  assert.equal(sanitizeGuests([{ id, url: rack, name: 'Rack' }], own).length, 1);
  assert.equal(sanitizeGuests([{ id, url: `${own}/discobot/`, name: 'Rack' }], own).length, 0);
});

const grid = () => Object.fromEntries(DRUM_ROWS.map(drum => [drum, { steps: Array<boolean>(16).fill(false) }]));
const step = (active: boolean) => ({ active, velocity: 1, note: 'C3' });
test('an export empties the lane the guest played but keeps it to carry the guest\'s take, in its own stem', () => {
  const take = { left: new Float32Array(4).fill(1), right: new Float32Array(4).fill(1) };
  const synthParams = createDefaultSynthParameters();
  const scene = { synths: [{ id: 1, muted: false, synthParams, pattern: { steps: [step(true)] } }, { id: 2, muted: false, synthParams, pattern: { steps: [step(true)] } }], drumState: grid(), laneTakes: { 1: take } } as unknown as ExportArrangement;
  const out = leaveOutHanded(scene, [['synth:1']]);
  assert.equal(out.synths[0].muted, false);
  assert.equal(out.synths[0].pattern!.steps[0].active, false);
  assert.equal(out.synths[1].pattern!.steps[0].active, true);
  assert.deepEqual(stemParts(out).map(part => part.name), ['synth-1.wav', 'synth-2.wav']);
  const song = { ...scene, bars: [{ lanes: { 1: [step(true)] }, drums: grid() }, { lanes: { 1: [step(true)] }, drums: grid() }] } as unknown as ExportArrangement;
  const bars = leaveOutHanded(song, [['synth:1'], []]).bars!;
  assert.deepEqual(bars.map(bar => bar.lanes[1].map(entry => entry.active)), [[false], [true]], 'only in the bars it was so');
});

test('a take is mixed at the lane\'s level and pan, with its automation, and silent in a bar the lane is muted', () => {
  const params = { ...createDefaultSynthParameters(), gain: 0.5, pan: 0 };
  const times = [{ start: 0, duration: 1 }, { start: 1, duration: 1 }, { start: 2, duration: 1 }] as any;
  const bar = [step(false), step(false)] as any;
  const timeline = levelTimeline([bar, [], bar], params, [undefined, undefined, { level: [1, 0] }], times);
  assert.deepEqual(timeline.map(entry => [entry.time, entry.gain]), [[0, 0.5], [0.5, 0.5], [1, 0], [2, 1], [2.5, 0]]);
  const rate = 1000, ones = () => new Float32Array(3000).fill(1);
  const voice = [new Float32Array(3000), new Float32Array(3000)] as [Float32Array, Float32Array];
  const [left, right] = mixLaneTake(voice, { left: ones(), right: ones() }, timeline, rate, false);
  for (const [at, level] of [[100, 0.5], [900, 0.5], [1400, 0], [2400, 1], [2900, 0]]) assert.ok(Math.abs(left[at] - level) < 0.01, `${at}: ${left[at]}`);
  assert.deepEqual(left, right);
  const hard = mixLaneTake(voice, { left: ones(), right: new Float32Array(3000) }, [{ time: 0, gain: 1, pan: 1 }], rate, false);
  assert.ok(Math.abs(hard[0][500]) < 1e-6 && Math.abs(hard[1][500] - 1) < 1e-6, 'panned right, all of it is on the right');
  const looped = mixLaneTake(voice, { left: Float32Array.of(1, 0), right: Float32Array.of(1, 0) }, [{ time: 0, gain: 1, pan: 0 }], rate, true);
  assert.deepEqual([...looped[0].slice(0, 4)], [1, 0, 1, 0], 'a loop\'s take is laid end to end');
});

test('the live arpeggiator hands its pulses on as early as a guest playing the lane needs', () => {
  const played: number[] = [];
  const arp = new LiveArp(() => 10, 1e6);
  const lane = (ahead?: () => number) => ({ beat: () => 0.1, pulses: () => [{ note: 'C4', offset: 0, duration: 0.05 }], play: (_note: string, time: number) => { played.push(time); }, ...(ahead ? { ahead } : {}) });
  arp.press(1, 'C4', 1, lane());
  const usual = played.length;
  arp.stop();
  played.length = 0;
  arp.press(1, 'C4', 1, lane(() => 0.35));
  arp.stop();
  assert.ok(usual <= 2 && played.length >= 4, `${usual} then ${played.length}`);
});
