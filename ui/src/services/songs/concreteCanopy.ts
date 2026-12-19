import type { Hits, Placed, SampleSong } from '../sampleSong';
import { at, bars, glide, held, louder, perStep, points, ramp, rising } from './helpers';

// Concrete Canopy: jungle in G minor, after the chopped breaks and sound-system bass of the middle nineties. The
// break is cut up bar by bar (five chops, some rushed into repeats, its ghost notes left to chance) and its
// snares are pitched up and down by automation; a sub that slides, a dub organ on the off-beats, a dark pad and
// a siren; and a half-time dub section where the echo is thrown back on itself.

const STEPS = 8 * 16;
const HATS: Hits['closedHH'] = bars(8, (eighth): [number, number, number, number] => [eighth * 2, eighth % 2 ? 0.35 : 0.55, 1, eighth % 2 ? 0.85 : 1]);
const CHOPS: Hits[] = [
  { kick: [0, 2, [10, 0.9], [11, 0.6]], snare: [4, [7, 0.35, 1, 0.8], [9, 0.3, 1, 0.7], 12, [15, 0.4, 1, 0.8]], closedHH: HATS },
  { kick: [0, 2, [10, 0.9]], snare: [4, [7, 0.35], [9, 0.35], [14, 0.95]], closedHH: HATS },
  // The snare dragged forward, then rushed.
  { kick: [0, [6, 0.8], [11, 0.8]], snare: [[3, 0.9], [4, 0.5, 2], [9, 0.9], [12, 0.8, 3]], closedHH: HATS, openHH: [[14, 0.5]] },
  { kick: [0, [8, 0.8]], snare: [4, [6, 0.5], [7, 0.6], [10, 0.8, 2], [12, 0.9, 2], [14, 1, 4]], closedHH: HATS, crash: [[8, 0.5]] },
  { kick: [0, [1, 0.6], [10, 0.9]], snare: [[4, 1], [5, 0.4], [12, 1], [13, 0.5, 3, 0.6]], closedHH: HATS, ride: [[6, 0.6], [7, 0.5]], snare2: [[14, 0.7], [15, 0.6]] },
];
const chopped = (order: number[]): Hits[] => order.map((chop, bar) => (bar === 0 ? { ...CHOPS[chop], crash: at(0.8, 0) } : CHOPS[chop]));
const BREAK_A = chopped([0, 1, 0, 2, 0, 1, 4, 3]);
const CONGAS: Hits['extra1'] = [[3, 0.6], [6, 0.8], [7, 0.4, 1, 0.6], [11, 0.65], [14, 0.8, 2, 0.8]];
const SHAKER: Hits['extra2'] = bars(16, (step): [number, number] => [step, step % 4 === 2 ? 0.5 : 0.25]);
const BREAK_B = chopped([4, 2, 0, 3, 4, 1, 2, 3]).map((bar): Hits => ({ ...bar, extra1: CONGAS, extra2: SHAKER }));
const HALF: Hits = { kick: [0, [10, 0.7]], snare: [8], closedHH: at(0.3, 2, 6, 10, 14), extra1: CONGAS, extra3: [[12, 0.5, 1, 0.5]] };

const ROOTS = ['G1', 'G1', 'D#1', 'F1'];
const sub = bars(8, (bar): Placed[] => {
  const root = ROOTS[bar % 4];
  return bar % 4 === 3
    ? [[0, root, 5, 0.95], [6, 'G1', 3, 0.85, { slide: true }], [10, 'A#1', 2, 0.8, { slide: true }], [12, 'D1', 4, 0.9, { slide: true }]]
    : [[0, root, 6, 0.95], [8, root, 2, 0.75], [11, root === 'G1' ? 'A#1' : 'G1', 3, 0.85, { slide: true }]];
});
// The mid bass answers the sub in its gaps.
const growl = bars(8, (bar): Placed[] => (bar % 2
  ? [[6, 'G2', 2, 0.8], [8, 'F2', 1, 0.7], [10, 'D2', 3, 0.85], [14, 'C2', 2, 0.7, { ratchet: 2 }]]
  : [[6, 'G2', 1, 0.8], [7, 'A#2', 1, 0.6], [14, 'G2', 2, 0.75]]));
const SKANK_CHORDS = [['G3', 'A#3', 'D4'], ['G3', 'A#3', 'D4'], ['G3', 'A#3', 'D#4'], ['F3', 'A3', 'C4']];
const skank = bars(4, (bar): Placed[] => [[4, SKANK_CHORDS[bar], 1, 0.8], [6, SKANK_CHORDS[bar], 1, 0.45, { probability: 0.7 }], [12, SKANK_CHORDS[bar], 1, 0.8]]);
const PADS = [['G3', 'A#3', 'D4', 'F4'], ['D#3', 'G3', 'A#3', 'D4']];
const pad = (velocity = 0.65) => bars(8, (bar): Placed[] => (bar % 2 === 0 ? [[0, PADS[(bar / 2) % 2], 32, velocity]] : []));
// A twelve-sixteenth stab figure, going round against the bar.
const STABS: Placed[][] = [[[0, ['G4', 'A#4', 'D5'], 1, 0.85], [3, ['G4', 'A#4', 'D5'], 1, 0.6], [8, ['F4', 'A4', 'C5'], 1, 0.7, { probability: 0.75 }]]];
const SIREN = bars(8, (bar): Placed[] => (bar % 4 === 0 ? [[0, 'G4', 12, 0.7]] : bar % 4 === 2 ? [[8, 'D5', 8, 0.6]] : []));
// The snare's pitch: up a step with each rush, and back.
const SNARE_TUNE = perStep(8, 16, (bar, step) => (bar % 4 === 3 && step >= 10 ? Number((0.1 + (step - 10) * 0.1).toFixed(2)) : bar % 4 === 2 ? -0.25 : 0));
// The climb's roll: quarters, quarters, eighths, then sixteenths that triple.
const CLIMB = bars(4, (bar): Hits => {
  const every = [4, 4, 2, 1][bar];
  return { closedHH: HATS, snare: bars(16 / every, (hit): [number, number, number] => [hit * every, Number((0.4 + bar * 0.12 + hit * 0.01).toFixed(2)), bar === 3 && hit >= 8 ? 3 : 1]) };
});

export const CONCRETE_CANOPY: SampleSong = {
  id: 'concrete-canopy', name: 'Concrete Canopy', genre: 'Jungle',
  hint: 'Jungle in G minor at 166 BPM, after the sound systems of the middle nineties: a break chopped five ways, rushed into repeats, its ghost notes left to chance and its snares pitched by automation, a sub that slides between notes, a growling bass in its gaps, a dub organ on the off-beats, stabs looping every twelve sixteenths, a siren, a conga, a shaker and a cowbell on drum rows of their own, and a half-time dub section where the echo feeds back on itself',
  tempo: 166, kit: 'recorded', drumVolume: 0.65, level: 0.6,
  lanes: [
    { preset: 'builtin-bass-sub', name: 'Sliding Sub', sound: { ...glide(0.07), gain: 2.8, duck: 0.25, fxSends: { reverb: 0 } } },
    { preset: 'builtin-bass-reese', name: 'Growl', sound: { duck: 0.25, inserts: { drive: 0.4 }, fxSends: { reverb: 0.05 } } },
    { preset: 'builtin-keys-organ', name: 'Dub Organ', sound: { gain: 0.55, pan: -0.2, inserts: { tone: -0.2 }, fxSends: { delay: 0.4, reverb: 0.3 } } },
    { preset: 'builtin-pad-dark', name: 'Night Pad', sound: { duck: 0.35, fxSends: { reverb: 0.45, auxB: 0.35 } } },
    { preset: 'builtin-pluck-stab', name: 'Rave Stab', sound: { gain: 1, pan: 0.25, fxSends: { delay: 0.25, reverb: 0.25, auxA: 0.3 } } },
  ],
  rows: { extra1: { percType: 'conga', volume: 0.55, pan: -0.35 }, extra2: { percType: 'shaker', volume: 0.35, pan: 0.35 }, extra3: { percType: 'cowbell', volume: 0.35, delaySend: 0.8 } },
  drums: { kick: { reverbSend: 0 }, snare: { volume: 0.85 }, ride: { pan: 0.3 }, snare2: { pan: -0.3 } },
  drumSends: { reverb: 0.2, delay: 0.1 },
  effects: {
    delay: { enabled: true, feedback: 0.45, mix: 0.25, sync: '1/8d', color: 0.35 },
    reverb: { enabled: true, kind: 'spring', decay: 2.6, mix: 0.25, preDelay: 0.02, damping: 0.4 },
    aux: [{ kind: 'echo', level: 0.45, main: 0.241, shape: 0.5, sync: '1/8t' }, { kind: 'hall', level: 0.7, main: 4.5, shape: 0.4 }],
  },
  envelopes: [
    { target: 'lane:2:cutoff', points: [[0, 0, 300], [2, 0, 900], [3, 0, 2200], [4, 0, 700], [5, 0, 1500], [7, 0, 4500], [8, 0, 500]] },
    { target: 'fx:auxB.level', points: [[0, 0, 0.8], [2, 0, 0.4], [4, 0, 0.9], [5, 0, 0.4], [8, 0, 0.9]] },
  ],
  scenes: [
    { id: 'canopy-dusk', name: 'Dusk', color: 'blue', bars: 8, laneBars: { 5: 1 }, loops: { 5: 12 }, shares: { 5: 'stab' }, lanes: { 4: pad(), 5: STABS },
      drums: bars(8, (bar): Hits => (bar < 4 ? { extra2: SHAKER } : { closedHH: HATS, extra2: SHAKER, ...(bar === 7 ? { snare: rising(0.3, 1, [8, 10, 12, 13, 14, 15]) } : {}) })),
      automation: { 4: { cutoff: points(STEPS, { 0: 350, 127: 3000 }) } }, ramps: { 4: ['cutoff'] }, drumAutomation: { extra2: { volume: ramp(STEPS, 0.08, 0.4) } } },
    { id: 'canopy-roots', name: 'Roots', color: 'green', bars: 8, laneBars: { 3: 4 }, shares: { 1: 'sub', 3: 'skank' }, lanes: { 1: sub, 3: skank, 4: pad(0.45) }, drums: BREAK_A,
      drumAutomation: { snare: { tune: SNARE_TUNE, reverbSend: perStep(8, 16, (bar, step) => (bar % 4 === 3 && step === 14 ? 1 : 0.25)) } } },
    { id: 'canopy-break', name: 'Break', color: 'red', bars: 8, shares: { 1: 'sub', 3: 'skank', 5: 'stab' }, lanes: { 2: growl, 4: pad(0.4) }, drums: BREAK_B,
      drumAutomation: { snare: { tune: SNARE_TUNE }, extra1: { pan: points(STEPS, { 0: -0.6, 64: 0.6, 127: -0.6 }) } }, drumRamps: { extra1: ['pan'] } },
    // Half time: the organ alone with its echo, which feeds back further every fourth bar, and the siren.
    { id: 'canopy-dub', name: 'Dub', color: 'violet', bars: 8, shares: { 1: 'sub', 3: 'skank' },
      sounds: { 5: { preset: 'builtin-fx-siren', sound: { gain: 1.4 } } }, lanes: { 5: SIREN }, drums: bars(8, (bar): Hits => (bar === 0 ? { ...HALF, crash: [0] } : HALF)),
      drumAutomation: { snare: { delaySend: perStep(8, 16, (bar, step) => (step === 8 ? (bar % 2 ? 1 : 0.2) : null)), tune: held(STEPS, -0.35) } },
      fx: { 'delay.feedback': points(STEPS, { 0: 0.5, 48: 0.5, 63: 0.82, 64: 0.5, 112: 0.5, 127: 0.82 }), 'delay.mix': points(STEPS, { 0: 0.3, 127: 0.5 }) }, fxRamps: ['delay.feedback', 'delay.mix'] },
    // The low end cut away and the roll tightening, before the last drop.
    { id: 'canopy-climb', name: 'Climb', color: 'pink', bars: 4, lanes: { 2: growl.slice(0, 4), 4: pad(0.7).slice(0, 4) }, drums: CLIMB,
      drumAutomation: { snare: { tune: ramp(64, -0.4, 0.8) } }, fx: { 'eq.low': points(64, { 0: 0, 63: -10 }) }, fxRamps: ['eq.low'] },
    { id: 'canopy-out', name: 'Out', color: 'blue', bars: 8, tempo: 166, tempoTo: 150, shares: { 3: 'skank' }, lanes: { 1: sub.map((bar, index) => (index < 4 ? bar : [])), 4: louder(pad(), 0.9) },
      drums: bars(8, (bar): Hits => (bar < 4 ? CHOPS[bar % 2] : bar < 6 ? { closedHH: HATS, extra2: SHAKER } : { extra2: SHAKER })),
      drumAutomation: { extra2: { volume: ramp(STEPS, 0.4, 0.05) } } },
  ],
  // Two minutes and 37 seconds.
  order: [['canopy-dusk', 1], ['canopy-roots', 2], ['canopy-break', 3], ['canopy-dub', 2], ['canopy-climb', 1], ['canopy-break', 3], ['canopy-roots', 1], ['canopy-out', 1]],
};
