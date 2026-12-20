import type { Hits, Placed, SampleSong } from '../sampleSong';
import { RACK_GUEST, rackPatch, type RackSettings } from './discobotRack';
import { at, bars, every, glide, louder, perStep, points, ramp, vibrato } from './helpers';

// Copper Meridian: Berlin school in E minor, after the long sequencer pieces of the seventies, on a pattern of its
// own. A running bass whose notes are Discobot's and whose sound is a modular synth's: the guest Discobot Rack plays
// the lane, its filter set differently in every scene, while a flock of its oscillators gathers round the choir's
// chords and its own sequencer rings bells. A second sequence of twelve steps drifts against the first. Half way
// the modular is switched off, and a felt piano and a flute have the room to themselves.

const STEPS = 8 * 16;
// Two bars to each chord: E minor, C, A minor, D with its third left out until the end.
const RUNS = [
  ['E2', 'E2', 'B2', 'E3', 'G3', 'B2', 'D3', 'E3'], ['C2', 'C2', 'G2', 'C3', 'E3', 'G2', 'B2', 'C3'],
  ['A1', 'A1', 'E2', 'A2', 'C3', 'E2', 'G2', 'A2'], ['D2', 'D2', 'A2', 'D3', 'E3', 'A2', 'B2', 'D3'],
];
const CHORDS = [['E3', 'B3', 'D4', 'G4'], ['C3', 'G3', 'B3', 'E4'], ['A2', 'E3', 'C4', 'G4'], ['D3', 'A3', 'E4', 'A4']];
// Sixteenths, leaning on the first, fourth and seventh of every eight. `busy` fills the gaps and lets notes stutter.
const run = (busy: boolean): Placed[][] => bars(8, (bar): Placed[] => {
  const notes = RUNS[Math.floor(bar / 2)];
  return bars(16, step => step).filter(step => busy || (step % 8 !== 1 && step !== 13)).map((step): Placed => {
    const strong = step % 8 === 0 || step % 8 === 3 || step % 8 === 6;
    return [step, notes[step % 8], 1, strong ? 0.95 : 0.6, busy && bar % 2 === 1 && step === 14 ? { ratchet: 2 } : {}];
  });
});
const CHOIR: Placed[][] = bars(8, (bar): Placed[] => (bar % 2 === 0 ? [[0, CHORDS[bar / 2], 31, 0.7]] : []));
// Twelve sixteenths against the bar's sixteen, of notes that belong to all four chords.
const SECOND: Placed[][] = [[[0, 'B4', 1, 0.8], [2, 'E5', 1, 0.6], [3, 'D5', 1, 0.5], [5, 'G4', 1, 0.7], [7, 'B4', 1, 0.5], [8, 'D5', 1, 0.65], [10, 'G5', 1, 0.55, { probability: 0.7 }]]];
const FLUTE: Placed[][] = [
  [[0, 'B4', 8, 0.75], [8, 'D5', 4, 0.65], [12, 'E5', 4, 0.7]], [[0, 'F#5', 6, 0.75], [6, 'E5', 10, 0.7]],
  [[0, 'G4', 6, 0.7], [6, 'B4', 4, 0.65], [10, 'D5', 6, 0.7]], [[0, 'E5', 12, 0.7]],
  [[0, 'C5', 8, 0.75], [8, 'B4', 4, 0.65], [12, 'A4', 4, 0.65]], [[0, 'G4', 6, 0.7], [6, 'A4', 10, 0.7]],
  [[0, 'A4', 6, 0.7], [6, 'D5', 4, 0.7], [10, 'F#5', 6, 0.75]], [[0, 'E5', 14, 0.7]],
];
const LEAD: Placed[][] = [
  [[0, 'E5', 12, 0.85], [12, 'G5', 4, 0.8, { slide: true }]], [[0, 'F#5', 6, 0.85], [6, 'D5', 4, 0.75], [10, 'B4', 6, 0.75, { slide: true }]],
  [[0, 'C5', 8, 0.8], [8, 'E5', 8, 0.85, { slide: true }]], [[0, 'D5', 4, 0.75], [4, 'B4', 12, 0.8]],
  [[0, 'A4', 6, 0.75], [6, 'C5', 4, 0.75], [10, 'E5', 6, 0.85, { slide: true }]], [[0, 'G5', 10, 0.9], [10, 'E5', 6, 0.75]],
  [[0, 'F#5', 8, 0.9], [8, 'A5', 8, 0.9, { slide: true }]], [[0, 'B5', 4, 0.95, { slide: true }], [4, 'A5', 4, 0.8], [8, 'F#5', 8, 0.8]],
];
// The piano's left hand and its broken chord.
const PIANO: Placed[][] = bars(8, (bar): Placed[] => {
  const [low, ...rest] = CHORDS[Math.floor(bar / 2)];
  return bar % 2 === 0 ? [[0, low, 14, 0.6], [4, rest[0], 4, 0.45], [6, rest[1], 4, 0.45], [10, rest[2], 6, 0.5]] : [[2, rest[1], 4, 0.4], [6, rest[2], 8, 0.45]];
});

const HATS: Array<[number, number]> = bars(16, step => [step, step % 4 === 2 ? 0.45 : step % 2 ? 0.18 : 0.28]);
const TICK: Hits = { closedHH: at(0.35, 2, 6, 10, 14), extra1: bars(16, (step): [number, number] => [step, step % 4 === 0 ? 0.45 : 0.22]) };
const PULSE: Hits = { kick: at(0.85, 0, 8), closedHH: HATS, extra1: TICK.extra1 };
const DRIVE: Hits = { kick: at(0.9, 0, 4, 8, 12), closedHH: HATS, extra1: TICK.extra1, snare: at(0.6, 4, 12), openHH: at(0.35, 14) };
const TOMS: Hits = { snare2: [[8, 0.6], [10, 0.5], [11, 0.6]], ride: [[13, 0.6], [14, 0.7], [15, 0.8]] };
const filled = (beat: Hits): Hits[] => bars(8, (bar): Hits => (bar === 7 ? { ...beat, ...TOMS } : bar === 0 ? { ...beat, crash: at(0.5, 0) } : beat));

const REST: RackSettings = { cutoff: 130, peak: 0.35, amount: 0.35, sweep: 0.15, drive: 0.1, bass: 0.26, fall: 160, flock: 0.5, follow: 0.2, spread: 0.6, bells: 0.4, hits: 3, turn: 0, bright: 0.2, repeats: 0.6 };
const rack = (set: Partial<RackSettings>, volume = 0.37) => ({ [RACK_GUEST.id]: { volume, state: rackPatch({ ...REST, ...set }) } });

export const COPPER_MERIDIAN: SampleSong = {
  id: 'copper-meridian', name: 'Copper Meridian', genre: 'Berlin school',
  hint: 'Berlin school in E minor at 116 BPM, after the long sequencer pieces of the seventies: a running bass whose notes are Discobot\'s and whose sound is the guest modular synth Discobot Rack\'s, patched anew in each scene, with a flock of its oscillators gathering round the choir\'s chords and its own sequencer ringing bells through a tape echo, a second sequence of twelve steps drifting against the first, a gliding lead, a shaker on a drum row of its own, and a break where the modular is switched off for a felt piano and a flute',
  tempo: 116, kit: 'clean-analog', drumVolume: 0.55, level: 0.44, guests: [RACK_GUEST],
  lanes: [
    // Its own sound is heard only where the rack's site has not been allowed.
    { preset: 'builtin-bass-pro', name: 'Modular Bass', sound: { gain: 2, duck: 0.25, fxSends: { reverb: 0.08, delay: 0.12 } } },
    { preset: 'builtin-pluck-pro', name: 'Second Sequence', sound: { gain: 1.8, pan: -0.35, duck: 0.2, fxSends: { delay: 0.4, reverb: 0.2, auxA: 0.2 } } },
    { preset: 'builtin-pad-m1-voices', name: 'Tape Choir', sound: { ...vibrato(0.06, 4.5), gain: 0.8, duck: 0.2, inserts: { tone: -0.2 }, fxSends: { reverb: 0.45, chorus: 0.4 } } },
    { preset: 'builtin-lead-ms-hollow', name: 'Flute', sound: { ...glide(0.04), ...vibrato(0.1, 5), gain: 1.1, pan: 0.25, inserts: { tone: -0.25 }, fxSends: { delay: 0.25, reverb: 0.5, auxB: 0.3 } } },
    { preset: 'builtin-lead', name: 'Long Lead', sound: { ...glide(0.12), ...vibrato(0.14, 5.2), gain: 2.4, pan: 0.1, fxSends: { delay: 0.45, reverb: 0.35, auxB: 0.2 } } },
  ],
  rows: { extra1: { percType: 'shaker', volume: 0.4, pan: 0.35 } },
  drums: { kick: { reverbSend: 0 }, snare: { reverbSend: 0.7 }, snare2: { pan: -0.4, reverbSend: 0.8 }, ride: { pan: 0.4, reverbSend: 0.8 } },
  drumSends: { reverb: 0.25, delay: 0.08 },
  effects: {
    delay: { enabled: true, feedback: 0.5, mix: 0.28, sync: '1/8d' },
    reverb: { enabled: true, kind: 'hall', decay: 4.5, mix: 0.3, preDelay: 0.025, damping: 0.45 },
    chorus: { enabled: true, mix: 0.35, depth: 0.6, rate: 0.35 },
    phaser: { enabled: true, rate: 0.12, depth: 0.8, feedback: 0.45, mix: 0.15 },
    aux: [{ kind: 'echo', level: 0.45, main: 0.259, shape: 0.5, sync: '1/8' }, { kind: 'hall', level: 0.55, main: 6, shape: 0.35 }],
  },
  envelopes: [
    { target: 'lane:2:cutoff', points: [[0, 0, 500], [2, 0, 900], [3, 0, 2600], [4, 0, 900], [5, 0, 5000], [7, 0, 2000], [9, 0, 400]] },
    { target: 'fx:phaser.mix', points: [[0, 0, 0.1], [4, 0, 0.35], [5, 0, 0.1], [7, 0, 0.3], [9, 0, 0.4]] },
  ],
  scenes: [
    // The choir, the flock finding its chords, and three bells a bar. The rack holds the bass and has no notes for it yet.
    { id: 'copper-warm', name: 'Warming Up', color: 'blue', bars: 8, shares: { 3: 'choir' }, lanes: { 3: CHOIR }, drums: bars(8, (bar): Hits => (bar < 4 ? {} : { extra1: TICK.extra1 })),
      guests: rack({ follow: 0.05, spread: 0.8 }), drumAutomation: { extra1: { volume: ramp(STEPS, 0.05, 0.4) } } },
    // The sequence, behind a filter that is nearly shut.
    { id: 'copper-sequence', name: 'Sequence', color: 'teal', bars: 8, shares: { 3: 'choir' }, lanes: { 1: run(false) }, drums: every(8, TICK),
      guests: rack({ cutoff: 150, peak: 0.5, amount: 0.4, sweep: 0.3, hits: 3, turn: 2, flock: 0.4 }) },
    { id: 'copper-meridian', name: 'Meridian', color: 'green', bars: 8, laneBars: { 2: 1 }, loops: { 2: 12 }, shares: { 1: 'run', 2: 'second', 3: 'choir' }, lanes: { 1: run(true), 2: SECOND, 4: FLUTE },
      drums: filled(PULSE), guests: rack({ cutoff: 240, peak: 0.55, amount: 0.5, sweep: 0.3, drive: 0.2, fall: 200, flock: 0.32, follow: 0.35, hits: 5, bright: 0.3 }),
      drumAutomation: { closedHH: { pan: perStep(8, 16, (bar, step) => Number((Math.sin((bar * 16 + step) * 0.2) * 0.5).toFixed(3)) || 0) } } },
    // The modular switched off: the lane it plays is silent and it is muted, its echo with it.
    { id: 'copper-off', name: 'Switched Off', color: 'violet', bars: 8, laneBars: { 2: 8 }, sounds: { 2: { preset: 'builtin-keys-felt', sound: { gain: 2 } } },
      lanes: { 2: PIANO, 4: FLUTE }, drums: bars(8, (bar): Hits => (bar === 7 ? TOMS : {})),
      drumAutomation: { ride: { volume: points(STEPS, { 125: 0.5, 126: 0.6, 127: 0.75 }) } },
      fx: { 'reverb.mix': points(STEPS, { 0: 0.3, 127: 0.45 }) }, fxRamps: ['reverb.mix'] },
    // Everything: the filter open and driven, seven bells, and the long lead.
    { id: 'copper-overload', name: 'Overload', color: 'red', bars: 8, shares: { 1: 'run', 2: 'second', 3: 'choir' }, lanes: { 5: LEAD },
      drums: filled(DRIVE), guests: rack({ cutoff: 420, peak: 0.6, amount: 0.6, sweep: 0.4, drive: 0.4, fall: 280, flock: 0.28, follow: 0.5, spread: 0.4, hits: 7, bright: 0.45, repeats: 0.5 }),
      drumAutomation: { openHH: { pan: perStep(8, 16, (bar, step) => (step === 14 ? (bar % 2 ? 0.5 : -0.5) : null)) } },
      fx: { 'reverb.mix': points(STEPS, { 0: 0.3 }) } },
    // The filter closes, the drums leave, and the flock scatters.
    { id: 'copper-dusk', name: 'Dusk', color: 'pink', bars: 8, shares: { 2: 'second', 3: 'choir' }, lanes: { 1: louder(run(false), 0.85), 4: louder(FLUTE, 0.8) },
      drums: bars(8, (bar): Hits => (bar < 4 ? PULSE : bar < 6 ? TICK : {})), guests: rack({ cutoff: 110, peak: 0.45, amount: 0.3, sweep: 0.1, flock: 0.45, follow: 0, spread: 0.9, hits: 2, turn: 4, repeats: 0.75 }),
      drumAutomation: { kick: { volume: ramp(STEPS, 0.8, 0.3) } } },
  ],
  // 104 bars at 116 BPM: three minutes and 35 seconds.
  order: [['copper-warm', 1], ['copper-sequence', 2], ['copper-meridian', 2], ['copper-off', 1], ['copper-meridian', 1], ['copper-overload', 2], ['copper-sequence', 1], ['copper-overload', 1], ['copper-dusk', 2]],
};
