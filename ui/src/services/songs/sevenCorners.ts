import type { Hits, Placed, SampleSong } from '../sampleSong';
import { at, bars, held, louder, moved, perStep, points, ramp, rising } from './helpers';

// Seven Corners: math rock in D major and B minor, on tunes of its own. Two clean guitars tap figures of ten and
// twelve sixteenths against bars of fourteen, so they only meet again after many bars; the sections change
// metre (7/8, 5/4, 4/4); the stops are hit by everyone together; and the only plain 4/4 is the release.

const SEVEN = 14, FIVE = 20;
const TAP: Placed[][] = [[[0, 'D5', 1, 0.85], [1, 'A4', 1, 0.6], [2, 'F#5', 1, 0.75], [3, 'E5', 1, 0.65], [4, 'A4', 1, 0.6],
  [5, 'C#5', 1, 0.8], [6, 'A4', 1, 0.55], [7, 'E5', 1, 0.75], [8, 'D5', 1, 0.6], [9, 'B4', 1, 0.65]]];
const ANSWER: Placed[][] = [[[0, 'F#4', 2, 0.8], [2, 'D4', 1, 0.6], [3, 'A4', 2, 0.75], [5, 'B4', 1, 0.6], [6, 'D4', 2, 0.75], [8, 'E4', 1, 0.6], [9, 'F#4', 1, 0.7, { slide: true }], [10, 'A4', 2, 0.65]]];
const fifthOf = (root: string) => moved([[0, root]], 7)[0][1];
const SEVEN_ROOTS = ['D2', 'D2', 'B1', 'B1', 'G1', 'G1', 'A1', 'A1'];
const sevenBass = bars(8, (bar): Placed[] => {
  const root = SEVEN_ROOTS[bar], fifth = fifthOf(root);
  return [[0, root, 3, 0.95], [4, root, 2, 0.8], [7, fifth, 1, 0.65], [8, root, 2, 0.9], [11, fifth, 1, 0.7], [12, root, 2, 0.75]];
});
const CHORDS: Record<string, string[]> = { D: ['D3', 'A3', 'E4', 'F#4'], Bm: ['B2', 'F#3', 'A3', 'D4'], G: ['G2', 'D3', 'A3', 'B3'], A: ['A2', 'E3', 'B3', 'C#4'] };
// The five: three, three, two, two eighths, the chords strummed up and down.
const fiveChords = bars(8, (bar): Placed[] => {
  const chord = CHORDS[['Bm', 'G', 'D', 'A'][bar % 4]];
  return [[0, chord, 5, 0.9, { strum: 0.08 }], [6, chord, 5, 0.8, { strum: -0.08 }], [12, chord, 3, 0.85, { strum: 0.06 }], [16, chord, 1, 0.6], [18, chord, 2, 0.8, { strum: -0.06 }]];
});
const fiveBass = bars(8, (bar): Placed[] => {
  const root = ['B1', 'G1', 'D2', 'A1'][bar % 4];
  return [[0, root, 4, 0.95], [6, root, 4, 0.85], [12, root, 2, 0.9], [16, fifthOf(root), 2, 0.7], [18, root, 2, 0.8]];
});
const FIVE_LINE: Placed[][] = [
  [[0, 'F#5', 6, 0.85], [6, 'E5', 4, 0.75], [12, 'D5', 4, 0.8], [16, 'B4', 4, 0.7]], [[0, 'D5', 6, 0.8], [6, 'B4', 6, 0.7], [12, 'G5', 8, 0.85]],
  [[0, 'F#5', 6, 0.85], [6, 'A5', 6, 0.9], [12, 'F#5', 4, 0.8], [16, 'D5', 4, 0.7]], [[0, 'E5', 12, 0.85], [12, 'C#5', 4, 0.7], [16, 'A4', 4, 0.7]],
];
const openChords = bars(8, (bar): Placed[] => [[0, CHORDS[['G', 'D', 'A', 'Bm'][bar % 4]], 14, 0.85, { strum: 0.15 }]]);
const openBass = bars(8, (bar): Placed[] => {
  const root = ['G1', 'D2', 'A1', 'B1'][bar % 4];
  return [[0, root, 6, 0.95], [6, root, 2, 0.7], [8, root, 6, 0.85], [14, fifthOf(root), 2, 0.7]];
});
// The stops: one rhythm for the bass, the chords and the kit, with silence round it, more hits each bar.
const STOPS = [[0, 3, 10], [0, 3, 6, 10], [0, 3, 6, 10, 12], [0, 2, 4, 6, 8, 10, 12]];
const stopChords = STOPS.map((steps, bar): Placed[] => steps.map((step): Placed => [step, CHORDS[bar % 2 ? 'G' : 'Bm'], 1, 0.95]));
const stopBass = STOPS.map((steps, bar): Placed[] => steps.map((step): Placed => [step, bar % 2 ? 'G1' : 'B1', 1, 0.95]));

const SEVEN_HATS: Hits['closedHH'] = bars(7, (eighth): [number, number, number, number] => [eighth * 2, eighth % 2 ? 0.35 : 0.6, eighth === 5 ? 2 : 1, 1]);
const SEVEN_BEAT: Hits = { kick: [0, [6, 0.8], [8, 0.9]], snare: [4, [7, 0.25, 1, 0.6], 12, [13, 0.3, 1, 0.5]], closedHH: SEVEN_HATS };
const SEVEN_TURN: Hits = { kick: [0, [3, 0.8], [8, 0.9]], snare: [4, [9, 0.7], [10, 0.5, 2], 12], closedHH: SEVEN_HATS, snare2: [[11, 0.8]], openHH: [[13, 0.5]] };
const sevenBeats = bars(8, (bar): Hits => ({ ...(bar % 4 === 3 ? SEVEN_TURN : SEVEN_BEAT), ...(bar === 0 ? { crash: at(0.8, 0) } : {}) }));
const FIVE_BEAT: Hits = { kick: [0, [6, 0.85], [10, 0.6], 12], snare: [4, [9, 0.3, 1, 0.6], [16, 1], [19, 0.35]], extra1: bars(10, (eighth): [number, number] => [eighth * 2, eighth % 3 === 0 ? 0.7 : 0.4]) };
const fiveBeats = bars(8, (bar): Hits => (bar === 7
  ? { kick: [0, 6], snare: [4, ...rising(0.4, 1, [12, 13, 14, 15])], snare2: [[16, 0.9], [17, 0.8]], ride: [[10, 0.7], [11, 0.8]], crash: [[18, 0.8]] }
  : { ...FIVE_BEAT, ...(bar % 4 === 0 ? { crash: at(0.85, 0) } : {}) }));
const OPEN_BEAT: Hits = { kick: [0, [6, 0.7], [10, 0.85]], snare: [8, [15, 0.3]], openHH: at(0.55, 0, 4, 8, 12), extra2: [[4, 0.5], [12, 0.5]] };

export const SEVEN_CORNERS: SampleSong = {
  id: 'seven-corners', name: 'Seven Corners', genre: 'Math rock',
  hint: 'Math rock at 152 BPM, in 7/8, 5/4 and, for the release, plain 4/4: two clean guitars tapping loops of ten and twelve sixteenths against bars of fourteen, one of them a Surge plucked string, strummed chords through a drive, stops the whole band hits together, a ride and a tambourine on drum rows of their own, an envelope that brightens the guitars across the song, and a coda that slows down',
  tempo: 152, kit: 'recorded', drumVolume: 0.7, level: 0.6,
  lanes: [
    { preset: 'builtin-bass-pluck', name: 'Bass Guitar', sound: { gain: 1.5, inserts: { drive: 0.2 }, fxSends: { reverb: 0.05 } } },
    { preset: 'builtin-pluck-nylon', name: 'Tapping Guitar', sound: { gain: 1.5, pan: -0.5, inserts: { chorus: { mix: 0.25, depth: 0.4, rate: 0.5 } }, fxSends: { reverb: 0.25, delay: 0.15 } } },
    { preset: 'builtin-pluck', name: 'Answer Guitar', sound: { gain: 0.8, engine: 'surge', surge: { patch: 'plucked-string', macros: [0.4, 0.3, 0, 0, 0, 0, 0, 0] }, pan: 0.5, fxSends: { reverb: 0.25, auxA: 0.2 } } },
    { preset: 'builtin-keys-clav', name: 'Chord Guitar', sound: { gain: 0.6, pan: 0.1, inserts: { drive: 0.45, tone: -0.1 }, fxSends: { reverb: 0.2, drive: 0.2 } } },
    { preset: 'builtin-pluck-bell', name: 'Glockenspiel', sound: { pan: -0.15, fxSends: { reverb: 0.4, auxB: 0.3 } } },
  ],
  rows: { extra1: { cymbalType: 'ride', volume: 0.5, pan: 0.35 }, extra2: { percType: 'tambourine', volume: 0.45, pan: -0.3 } },
  drums: { kick: { reverbSend: 0 }, snare2: { pan: 0.25 }, ride: { pan: -0.2 } },
  drumSends: { reverb: 0.2 },
  effects: {
    delay: { enabled: true, feedback: 0.3, mix: 0.2, sync: '1/8' },
    reverb: { enabled: true, kind: 'room', decay: 1.5, mix: 0.2, preDelay: 0.01 },
    drive: { enabled: true, kind: 'overdrive' },
    aux: [{ kind: 'echo', level: 0.4, main: 0.197, shape: 0.35, sync: '1/8' }, { kind: 'hall', level: 0.5, main: 2.5, shape: 0.4 }],
  },
  envelopes: [
    { target: 'lane:2:cutoff', points: [[0, 0, 1200], [1, 0, 2500], [3, 0, 5000], [6, 0, 9000], [8, 0, 2000]] },
    { target: 'fx:reverb.mix', points: [[0, 0, 0.35], [1, 0, 0.18], [6, 0, 0.18], [7, 0, 0.3], [8, 0, 0.5]] },
  ],
  scenes: [
    { id: 'corners-tap', name: 'Tap', color: 'blue', signature: '7/8', bars: 8, laneBars: { 2: 1, 3: 1 }, loops: { 2: 10, 3: 12 }, shares: { 2: 'tap', 3: 'answer' }, lanes: { 2: TAP, 3: ANSWER },
      drums: bars(8, (bar): Hits => (bar < 4 ? {} : { closedHH: SEVEN_HATS, ...(bar === 7 ? { snare: rising(0.3, 0.9, [8, 10, 11, 12, 13]) } : {}) })),
      drumAutomation: { closedHH: { volume: perStep(8, SEVEN, (bar, step) => (bar >= 4 ? Number((0.25 + ((bar - 4) * SEVEN + step) / 56 * 0.35).toFixed(3)) : null)) } } },
    { id: 'corners-weave', name: 'Weave', color: 'green', signature: '7/8', bars: 8, shares: { 2: 'tap', 3: 'answer' }, lanes: { 1: sevenBass }, drums: sevenBeats,
      drumAutomation: { snare: { reverbSend: perStep(8, SEVEN, (bar, step) => (step === 12 ? (bar % 4 === 3 ? 1 : 0.3) : null)) } } },
    { id: 'corners-five', name: 'Five', color: 'red', signature: '5/4', bars: 8, laneBars: { 5: 4 }, lanes: { 1: fiveBass, 4: fiveChords, 5: FIVE_LINE }, drums: fiveBeats,
      automation: { 4: { cutoff: points(8 * FIVE, { 0: 2500, 80: 6000, 159: 3500 }) } }, ramps: { 4: ['cutoff'] } },
    // Everyone on the same hits, with hardly any reverb between them.
    { id: 'corners-stops', name: 'Stops', color: 'pink', signature: '7/8', bars: 4, lanes: { 1: stopBass, 4: stopChords },
      drums: STOPS.map((steps, bar): Hits => ({ kick: steps, snare: steps.slice(1).map((step): [number, number, number] => [step, 0.85, bar === 3 && step >= 8 ? 2 : 1]), crash: at(0.7, 0) })),
      drumAutomation: { snare: { tune: ramp(4 * SEVEN, -0.2, 0.4) } }, fx: { 'delay.mix': held(4 * SEVEN, 0), 'eq.mid': held(4 * SEVEN, 2) } },
    // The release, in four at last: the chords ring, and the glockenspiel's lane is an electric piano.
    { id: 'corners-open', name: 'Open', color: 'teal', bars: 8, laneBars: { 2: 1 }, loops: { 2: 10 },
      sounds: { 5: { preset: 'builtin-keys-suitcase' } },
      lanes: { 1: openBass, 2: louder(TAP, 0.8), 4: openChords, 5: bars(8, (bar): Placed[] => [[4, [['B4', 'D5'], ['A4', 'F#5'], ['C#5', 'E5'], ['D5', 'F#5']][bar % 4], 8, 0.7, { strum: 0.05 }]]) },
      drums: bars(8, (bar): Hits => ({ ...OPEN_BEAT, ...(bar === 0 ? { crash: [0] } : bar === 7 ? { snare: [8, ...rising(0.5, 1, [12, 13, 14, 15])] } : {}) })),
      drumAutomation: { extra2: { pan: perStep(8, 16, (_, step) => (step === 4 ? -0.5 : step === 12 ? 0.5 : null)) } },
      fx: { 'auxB.level': points(128, { 0: 0.4, 64: 0.8, 127: 0.4 }) }, fxRamps: ['auxB.level'] },
    { id: 'corners-coda', name: 'Coda', color: 'blue', signature: '7/8', bars: 8, tempo: 152, tempoTo: 96, shares: { 2: 'tap', 3: 'answer' }, lanes: { 5: [[[0, 'D5', 14, 0.6]], [], [[0, 'B4', 14, 0.55]], [], [[0, 'G4', 14, 0.5]], [], [[0, ['D5', 'A5'], 14, 0.6]], []] },
      drums: bars(8, (bar): Hits => (bar < 4 ? { kick: [0], closedHH: SEVEN_HATS } : bar === 7 ? {} : { kick: at(0.6, 0) })) },
  ],
  // Two minutes and 49 seconds.
  order: [['corners-tap', 1], ['corners-weave', 3], ['corners-five', 2], ['corners-weave', 1], ['corners-stops', 2], ['corners-five', 2], ['corners-open', 2], ['corners-coda', 1]],
};
