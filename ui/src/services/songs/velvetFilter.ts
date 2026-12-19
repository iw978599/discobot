import type { Hits, Placed, SampleSong } from '../sampleSong';
import { arp, at, bars, glide, held, louder, perStep, points, ramp, vibrato } from './helpers';

// Velvet Filter: French house in B minor, after the filtered disco of the late nineties, on a loop of its own.
// One chopped four-bar loop of chords, shared by every scene, behind a filter that an envelope opens and
// closes across the whole song; a disco bass in octaves; a clavinet scratching a six-step loop against the
// bar; a talkbox-like lead gliding between notes; disco strings; and in the last drop the lead's lane sings as
// a choir. The phaser washes over one section by the effects' automation.

const STEPS = 8 * 16;
const CHORDS = [['B3', 'D4', 'F#4', 'A4', 'C#5'], ['G#3', 'D4', 'E4', 'F#4'], ['G3', 'B3', 'D4', 'F#4'], ['F#3', 'A#3', 'C#4', 'E4']];
const ROOTS = ['B1', 'E1', 'G1', 'F#1'];

// The loop: each chord chopped as a sampled record would be, the same rhythm each bar.
const CHOP = [[0, 2, 0.9], [3, 1, 0.6], [6, 2, 0.8], [10, 1, 0.65], [12, 3, 0.85]] as const;
const LOOP: Placed[][] = bars(4, bar => CHOP.map(([step, length, velocity]): Placed => [step, CHORDS[bar], length, velocity]));
// The bass jumps octaves on the eighths, with ghost notes between.
const discoBass = (count = 8): Placed[][] => bars(count, bar => {
  const low = ROOTS[bar % 4], high = low.replace('1', '2');
  return [[0, low, 2, 0.95], [2, high, 1, 0.8], [4, low, 2, 0.9], [6, high, 1, 0.8], [7, high, 1, 0.45], [8, low, 2, 0.9], [10, high, 1, 0.8], [12, low, 1, 0.85], [13, low, 1, 0.5], [14, high, 2, 0.85]];
});
// The clavinet: six sixteenths that go round against the bar's sixteen, so its accent moves each bar.
const SCRATCH: Placed[][] = [[[0, ['B3', 'F#4'], 1, 0.85], [1, ['B3', 'F#4'], 1, 0.35, { probability: 0.6 }], [2, ['D4', 'A4'], 1, 0.6], [4, ['B3', 'F#4'], 1, 0.4, { probability: 0.7 }], [5, ['C#4', 'E4'], 1, 0.7]]];
// The talkbox: a two-bar phrase that slides into its high notes.
const TALK: Placed[][] = [
  [[0, 'F#4', 3, 0.85], [4, 'A4', 2, 0.8, { slide: true }], [6, 'B4', 4, 0.9], [11, 'D5', 2, 0.85, { slide: true }], [13, 'C#5', 3, 0.8]],
  [[0, 'B4', 3, 0.85], [4, 'A4', 2, 0.75], [6, 'F#4', 2, 0.8, { slide: true }], [8, 'E4', 4, 0.75], [12, 'F#4', 4, 0.85, { slide: true }]],
];
const STRINGS: Placed[][] = bars(8, bar => (bar % 4 === 3
  ? [[0, ['F#4', 'A#4', 'C#5'], 8, 0.7], [8, 'C#5', 2, 0.6], [10, 'E5', 2, 0.65], [12, 'F#5', 4, 0.75]]
  : [[0, CHORDS[bar % 4].slice(1).map(note => note.replace(/(\d)$/, (_, octave) => String(Number(octave) + 1))), 16, 0.6]]));

const HATS: Array<[number, number]> = bars(16, step => [step, step % 4 === 2 ? 0.45 : step % 2 ? 0.2 : 0.3]);
const KICKS: Hits = { kick: [0, 4, 8, 12], closedHH: HATS };
const GROOVE: Hits = { ...KICKS, clap: at(0.85, 4, 12), snare: at(0.4, 4, 12), openHH: at(0.6, 2, 6, 10, 14) };
const TAMBOURINE: Array<[number, number, number?, number?]> = [[4, 0.7], [12, 0.7], ...bars(16, (step): [number, number, number, number] => [step, 0.3, 1, 0.5]).filter(([step]) => step !== 4 && step !== 12)];
const FULL: Hits = { ...GROOVE, extra1: TAMBOURINE };
const fill = (beat: Hits): Hits[] => bars(8, bar => (bar === 7 ? { ...beat, snare: [[8, 0.6], [10, 0.7], [12, 0.8], [13, 0.8], [14, 0.9], [15, 1]], openHH: [] } : bar === 0 ? { ...beat, crash: [0] } : beat));

export const VELVET_FILTER: SampleSong = {
  id: 'velvet-filter', name: 'Velvet Filter', genre: 'French house',
  hint: 'French house in B minor at 124 BPM, after the filtered disco of the late nineties: one chopped four-bar loop of chords shared by every scene behind a filter an envelope sweeps across the whole song, a disco bass jumping octaves, a clavinet scratching a six-step loop against the bar, a talkbox-like lead that glides, disco strings, a phaser washed in by automation, a tambourine on a drum row of its own, and a last drop where the lead sings as a choir',
  tempo: 124, kit: 'tr-909', drumSwing: 0.12, drumVolume: 0.44, level: 0.5,
  lanes: [
    { preset: 'builtin-bass-pro', name: 'Disco Bass', swing: true, sound: { gain: 2.8, duck: 0.5, fxSends: { reverb: 0 } } },
    { preset: 'builtin-keys-jupiter', name: 'The Loop', sound: { gain: 0.7, duck: 0.7, inserts: { drive: 0.3 }, fxSends: { reverb: 0.15, chorus: 0.3 } } },
    { preset: 'builtin-keys-clav', name: 'Scratch', swing: true, sound: { gain: 0.7, pan: -0.35, duck: 0.4, inserts: { tone: 0.3 }, fxSends: { delay: 0.2, auxA: 0.3 } } },
    { preset: 'builtin-lead-cs80', name: 'Talkbox', sound: { ...glide(0.09), ...vibrato(0.12, 5), pan: 0.15, duck: 0.3, fxSends: { delay: 0.3, reverb: 0.25 } } },
    { preset: 'builtin-pad-strings', name: 'Disco Strings', sound: { pan: 0.3, duck: 0.5, fxSends: { reverb: 0.45, auxB: 0.3 } } },
  ],
  rows: { extra1: { percType: 'tambourine', volume: 0.55, pan: -0.25 } },
  drums: { clap: { reverbSend: 0.5 }, kick: { reverbSend: 0 }, openHH: { reverbSend: 0.25 } },
  drumSends: { reverb: 0.2, delay: 0.05 },
  effects: {
    delay: { enabled: true, feedback: 0.35, mix: 0.2, sync: '1/8d' },
    reverb: { enabled: true, kind: 'room', decay: 1.4, mix: 0.2, preDelay: 0.01 },
    phaser: { enabled: true, rate: 0.25, depth: 0.8, feedback: 0.5, mix: 0 },
    chorus: { enabled: true, mix: 0.3, depth: 0.5, rate: 0.6 },
    aux: [{ kind: 'echo', level: 0.4, main: 0.363, shape: 0.4, sync: '1/8d' }, { kind: 'hall', level: 0.5, main: 2.5, shape: 0.4 }],
  },
  // The loop's filter across the song: shut for the intro, opening as the bass comes, falling for the break,
  // wide open for the drops; and the low end of the whole mix cut until the bass arrives.
  envelopes: [
    { target: 'lane:2:cutoff', points: [[0, 0, 350], [1, 0, 1800], [2, 0, 6000], [3, 0, 900], [3, 6, 600], [4, 0, 9000], [5, 0, 14000], [6, 0, 6000], [7, 0, 300]] },
    { target: 'fx:eq.low', points: [[0, 0, -9], [1, 0, -9], [1, 2, 0], [6, 4, 0], [7, 0, -6]] },
  ],
  scenes: [
    { id: 'velvet-filtered', name: 'Filtered', color: 'violet', bars: 8, laneBars: { 2: 4 }, shares: { 2: 'loop' }, lanes: { 2: LOOP },
      drums: bars(8, bar => (bar < 4 ? { kick: [0, 4, 8, 12] } : KICKS)),
      drumAutomation: { closedHH: { tone: ramp(STEPS, 0.2, 0.7) } } },
    { id: 'velvet-bass', name: 'Bass', color: 'blue', bars: 8, shares: { 1: 'bass', 2: 'loop' }, lanes: { 1: discoBass() }, drums: fill(GROOVE),
      automation: { 1: { cutoff: ramp(STEPS, 500, 2400) } } },
    { id: 'velvet-groove', name: 'Groove', color: 'green', bars: 8, laneBars: { 3: 1 }, loops: { 3: 6 }, shares: { 1: 'bass', 2: 'loop', 3: 'scratch' },
      lanes: { 3: SCRATCH }, drums: fill(FULL),
      drumAutomation: { openHH: { pan: perStep(8, 16, (bar, step) => (step % 4 === 2 ? (bar % 2 ? 0.4 : -0.4) : null)) } } },
    // The kick and the bass out; the loop on another instrument behind its falling filter, strings and the lead.
    { id: 'velvet-break', name: 'Break', color: 'pink', bars: 8, laneBars: { 4: 2 }, shares: { 2: 'loop' },
      sounds: { 2: { preset: 'builtin-keys-ob', sound: { gain: 0.9, inserts: { drive: 0.2 } } } },
      lanes: { 4: TALK, 5: STRINGS }, drums: bars(8, bar => (bar < 6 ? { closedHH: HATS, extra1: at(0.6, 4, 12) } : { extra1: TAMBOURINE, clap: bar === 7 ? at(0.9, 12, 14, 15) : [] })),
      automation: { 5: { level: ramp(STEPS, 0.4, 0.85) } } },
    // Everything, the phaser washing in and out over the eight bars.
    { id: 'velvet-phase', name: 'Phase', color: 'teal', bars: 8, laneBars: { 4: 2 }, shares: { 1: 'bass', 2: 'loop', 3: 'scratch' },
      lanes: { 4: TALK, 5: louder(STRINGS, 0.8) }, drums: fill(FULL),
      fx: { 'phaser.mix': points(STEPS, { 0: 0, 64: 0.6, 127: 0 }), 'delay.feedback': points(STEPS, { 0: 0.35, 120: 0.35, 124: 0.7, 127: 0.35 }) }, fxRamps: ['phaser.mix'] },
    // The drop: the lead's lane a choir arpeggiating the chords' tops.
    { id: 'velvet-voices', name: 'Voices', color: 'red', bars: 8, shares: { 1: 'bass', 2: 'loop', 3: 'scratch' },
      sounds: { 4: { preset: 'builtin-pad-m1-voices', sound: { gain: 2.5, ...arp('updown', '1/8', 0.6, 1) } } },
      lanes: { 4: bars(8, bar => [[0, CHORDS[bar % 4].slice(1), 16, 0.7]]), 5: STRINGS }, drums: fill({ ...FULL, ride: at(0.3, 2, 6, 10, 14) }),
      fx: { 'eq.high': held(STEPS, 2) } },
    { id: 'velvet-out', name: 'Out', color: 'violet', bars: 8, shares: { 1: 'bass', 2: 'loop' }, lanes: {},
      drums: bars(8, bar => (bar < 4 ? GROOVE : bar < 7 ? KICKS : { kick: [0] })),
      drumAutomation: { kick: { volume: points(STEPS, { 64: 0.8, 112: 0.5 }) } }, drumRamps: { kick: ['volume'] } },
  ],
  // 96 bars at 124 BPM: three minutes and six seconds.
  order: [['velvet-filtered', 2], ['velvet-bass', 2], ['velvet-groove', 2], ['velvet-break', 1], ['velvet-phase', 2], ['velvet-voices', 2], ['velvet-out', 1]],
};
