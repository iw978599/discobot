// Automation in MIDI files (docs/PROJECT_AUTOMATION_PLAN.md, stage 3): controller messages at the right ticks and values,
// one number for each parameter, and a project without automation exporting as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTOMATION_CC, controllerValue } from '../src/services/automationMidi.ts';
import { AUTOMATABLE } from '../src/services/automation.ts';
import { createMidiFile } from '../src/utils/midiExport.ts';
import { DRUM_INSTRUMENTS } from '../src/services/drumKits.ts';
import type { Automation, DrumState, Pattern, SequencerStep } from '../src/types.ts';

const drums = (): DrumState => Object.fromEntries(DRUM_INSTRUMENTS.map(instrument => [instrument, {
  steps: Array(16).fill(false), stepVelocities: Array(16).fill(1), muted: false, solo: false, settings: { volume: 1, tone: .5, extra: .5 },
}])) as DrumState;
const steps = (): SequencerStep[] => Array.from({ length: 16 }, (_, index) => (index % 4 === 0 ? { active: true, note: 'C3', velocity: 0.8 } : { active: false, velocity: 0.7 }));
const row = (values: Record<number, number>) => Array.from({ length: 16 }, (_, step) => values[step] ?? null);
const lane = (extra: Partial<Pattern> = {}) => ({ id: 1, pattern: { id: 'p', name: 'Lead', tempo: 120, steps: steps(), ...extra } as Pattern });

interface Event { tick: number; status: number; a: number; b: number }
// Every channel voice message of every track, by track, with its absolute tick.
function parse(bytes: Uint8Array): Event[][] {
  const tracks: Event[][] = [];
  let at = 14;
  while (at < bytes.length) {
    const end = at + 8 + ((bytes[at + 4] << 24) | (bytes[at + 5] << 16) | (bytes[at + 6] << 8) | bytes[at + 7]);
    at += 8;
    let tick = 0, status = 0;
    const events: Event[] = [];
    while (at < end) {
      let delta = 0, byte;
      do { byte = bytes[at++]; delta = (delta << 7) | (byte & 0x7f); } while (byte & 0x80);
      tick += delta;
      if (bytes[at] === 0xff) { at += 2; let length = 0; do { byte = bytes[at++]; length = (length << 7) | (byte & 0x7f); } while (byte & 0x80); at += length; continue; }
      if (bytes[at] & 0x80) status = bytes[at++];
      const a = bytes[at++], b = (status & 0xf0) === 0xc0 || (status & 0xf0) === 0xd0 ? 0 : bytes[at++];
      events.push({ tick, status, a, b });
    }
    tracks.push(events);
  }
  return tracks;
}
const controllers = (events: Event[], controller?: number) => events.filter(event => (event.status & 0xf0) === 0xb0 && (controller === undefined || event.a === controller));
const file = (payload: Parameters<typeof createMidiFile>[0]) => createMidiFile(payload);
const base = { tempo: 120, drumState: drums(), drumMasterVolume: 1 };

test('every automatable parameter has its own controller, none reserved', () => {
  for (const key of AUTOMATABLE) assert.ok(key in AUTOMATION_CC, `${key} has a controller`);
  const numbers = Object.values(AUTOMATION_CC);
  assert.equal(new Set(numbers).size, numbers.length, 'no two share a number');
  for (const number of numbers) assert.ok(number >= 3 && number <= 119 && ![6, 32, 38].includes(number) && !(number >= 33 && number <= 63) && !(number >= 64 && number <= 69) && !(number >= 96 && number <= 101), `${number} is not a controller with another job`);
  assert.equal(AUTOMATION_CC.level, 7); assert.equal(AUTOMATION_CC.pan, 10); assert.equal(AUTOMATION_CC.cutoff, 74); assert.equal(AUTOMATION_CC.resonance, 71);
  assert.equal(AUTOMATION_CC.attack, 73); assert.equal(AUTOMATION_CC.release, 72);
});

test('a parameter is scaled across its range the way a knob travels', () => {
  assert.equal(controllerValue('pan', -1), 0);
  assert.equal(controllerValue('pan', 1), 127);
  assert.equal(controllerValue('pan', 0), 64);
  assert.equal(controllerValue('level', 2), 127);
  assert.equal(controllerValue('cutoff', 20), 0);
  assert.equal(controllerValue('cutoff', 20000), 127);
  assert.equal(controllerValue('cutoff', Math.sqrt(20 * 20000)), 64, 'a frequency is spread by ratio');
});

test('a lane\'s automated steps are written as controller messages at their ticks on the lane\'s channel', () => {
  const automation: Automation = { cutoff: row({ 0: 20, 4: 20000 }), pan: row({ 2: 1 }) };
  const [, lead] = parse(file({ ...base, synthLanes: [lane({ automation })] }));
  assert.deepEqual(controllers(lead, 74).map(event => [event.tick, event.status, event.b]), [[0, 0xb0, 0], [480, 0xb0, 127]]);
  assert.deepEqual(controllers(lead, 10).map(event => [event.tick, event.b]), [[240, 127]]);
  assert.equal(controllers(lead).length, 3);
  const second = parse(file({ ...base, synthLanes: [lane({ automation }), { ...lane({ automation }), id: 2 }] }));
  assert.ok(controllers(second[2]).every(event => event.status === 0xb1), 'the next lane is on the next channel');
});

test('a controller message comes before a note on the same tick, and a repeated value is sent once', () => {
  const automation: Automation = { level: row({ 0: 1, 4: 1, 8: 0.5 }) };
  const [, lead] = parse(file({ ...base, synthLanes: [lane({ automation })] }));
  assert.deepEqual(controllers(lead, 7).map(event => [event.tick, event.b]), [[0, 64], [960, 32]]);
  assert.equal((lead[0].status & 0xf0), 0xb0, 'the first message at tick 0 is the controller');
});

test('a ramped parameter is written at the points live playback sends, the steps between included', () => {
  const automation: Automation = { pan: row({ 0: -1, 8: 1 }) };
  const [, lead] = parse(file({ ...base, synthLanes: [lane({ automation, automationRamps: ['pan'] })] }));
  const pan = controllers(lead, 10);
  assert.equal(pan[0].tick, 0); assert.equal(pan[0].b, 0);
  assert.ok(pan.length > 8, 'a message for the glide\'s points, not one a step');
  assert.ok(pan.every((event, index) => index === 0 || (event.tick > pan[index - 1].tick && event.b >= pan[index - 1].b)), 'rising');
  assert.deepEqual([pan.at(-1)!.tick, pan.at(-1)!.b], [960, 127]);
  const held = parse(file({ ...base, synthLanes: [lane({ automation })] }))[1];
  assert.equal(controllers(held, 10).length, 2, 'without the ramp only the two steps');
});

test('a song\'s bars each carry their own automation, end to end', () => {
  const bar = (name: string, automation?: Automation) => ({ name, lanes: { 1: steps() }, drumState: drums(), ...(automation ? { laneAutomation: { 1: automation } } : {}) });
  const [, lead] = parse(file({ ...base, synthLanes: [lane()], bars: [bar('A', { pan: row({ 1: 0 }) }), bar('B'), bar('C', { pan: row({ 3: 1 }) })] }));
  assert.deepEqual(controllers(lead, 10).map(event => [event.tick, event.b]), [[120, 64], [2 * 1920 + 360, 127]]);
});

test('a project without automation exports exactly as it did', () => {
  const plain = file({ ...base, synthLanes: [lane()] });
  const emptied = file({ ...base, synthLanes: [lane({ automation: undefined, automationRamps: undefined })] });
  assert.deepEqual(Array.from(plain), Array.from(emptied));
  assert.equal(controllers(parse(plain).flat()).length, 0);
  assert.deepEqual(Array.from(file({ ...base, synthLanes: [lane()] })), Array.from(plain), 'and the same twice');
});

test('effects and drum automation are not written', () => {
  const state = drums();
  state.kick.steps[0] = true;
  state.kick.stepAutomation = { tune: Array.from({ length: 16 }, (_, step) => (step === 0 ? 1 : null)) };
  const tracks = parse(file({ ...base, drumState: state, synthLanes: [lane()], bars: [{ name: 'A', lanes: { 1: steps() }, drumState: state }] }));
  assert.equal(controllers(tracks.flat()).length, 0);
});
