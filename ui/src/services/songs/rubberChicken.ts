import type { Hits, Placed, SampleSong } from '../sampleSong';
import { arp, at, bars, every, glide, held, louder, moved, perStep, points, ramp, vibrato } from './helpers';

// Rubber Chicken: funk in E flat (written as D#), after the rubbery synth-bass funk of the late seventies, on a
// line of its own and not entirely serious. The bass is the song: it lands on the one, leaves holes, pops an
// octave up, runs back by semitones and falls over at the end of every fourth bar, its filter opened by how hard
// each note is played. A clavinet clucks round it, horns stab, and a squelchy lead does the chicken: three short
// notes and a squawk up an octave. The bass gets a solo, the two of them argue in a break with nothing else
// playing, and the last chorus goes up a semitone because it has to.

const STEPS = 8 * 16;
// Dominant chords all the way, so it is neither major nor minor: the ninth on E flat, then on A flat, then a
// B ninth falling to a sharp-nine on B flat, which leads home.
const HOME = ['G3', 'C#4', 'F4'], FOUR = ['F#3', 'C4', 'F4'], FALL = ['D#4', 'A4', 'C#5'], TURN = ['G#3', 'D4', 'C#5'];

// The line, four bars: the hook, its answer, the hook with a higher pop, and the pratfall.
const HOOK: Placed[] = [[0, 'D#1', 2, 1], [3, 'D#1', 1, 0.4], [5, 'D#2', 1, 0.95], [7, 'C#2', 1, 0.7], [8, 'D#2', 1, 0.9], [11, 'A#1', 1, 0.8], [12, 'C#2', 1, 0.75], [14, 'D#1', 1, 0.85]];
const ANSWER: Placed[] = [[0, 'D#1', 1, 1], [3, 'F#1', 1, 0.75, { slide: true }], [4, 'G1', 2, 0.95], [7, 'A#1', 1, 0.7], [8, 'C#2', 1, 0.95], [10, 'C2', 1, 0.8], [11, 'B1', 1, 0.8], [12, 'A#1', 1, 0.9], [14, 'G1', 1, 0.45], [15, 'D1', 1, 0.8]];
const HIGHER: Placed[] = [[0, 'D#1', 2, 1], [3, 'D#1', 1, 0.4], [5, 'D#2', 1, 0.9], [6, 'D#2', 1, 0.4], [7, 'F#2', 1, 0.95, { slide: true }], [8, 'G2', 1, 1], [10, 'D#2', 1, 0.8], [13, 'C#2', 1, 0.7, { ratchet: 2 }], [14, 'D#1', 1, 0.85]];
const PRATFALL: Placed[] = [[0, 'D#1', 1, 1], [2, 'D#1', 1, 0.45], [4, 'D#3', 2, 1, { slide: true }], [6, 'A2', 2, 0.9, { slide: true }], [8, 'D#2', 2, 0.9, { slide: true }], [10, 'A1', 2, 0.85, { slide: true }], [12, 'D#1', 1, 1], [14, 'D1', 1, 0.8, { ratchet: 2 }]];
const LINE = [HOOK, ANSWER, HIGHER, PRATFALL];
// The bridge moves the hook and its answer up to A flat, then walks the turnaround down.
const BRIDGE: Placed[][] = [
  moved(HOOK, 5), moved(ANSWER, 5), moved(HOOK, 5), moved(ANSWER, 5), HOOK, HIGHER,
  [[0, 'B1', 2, 1], [3, 'B1', 1, 0.45], [5, 'B2', 1, 0.95], [7, 'A2', 1, 0.75], [8, 'F#2', 2, 0.85], [11, 'D#2', 1, 0.75], [12, 'C#2', 1, 0.75], [14, 'B1', 1, 0.85]],
  [[0, 'A#1', 2, 1], [3, 'A#1', 1, 0.45], [5, 'A#2', 1, 0.95], [7, 'G#2', 1, 0.75], [8, 'F2', 1, 0.85], [10, 'D2', 1, 0.85], [12, 'C#2', 1, 0.9], [13, 'C2', 1, 0.9], [14, 'B1', 1, 0.95], [15, 'A#1', 1, 0.95]],
];
// The solo: busier every bar, tripping over itself, and out on a run up by semitones.
const SOLO: Placed[][] = [
  HOOK,
  [[0, 'D#1', 1, 1], [2, 'D#2', 1, 0.95], [3, 'C#2', 1, 0.6], [4, 'D#2', 1, 0.9], [6, 'F#2', 1, 0.85, { slide: true }], [7, 'G2', 1, 1], [9, 'F2', 1, 0.7], [10, 'D#2', 1, 0.85], [12, 'C#2', 1, 0.7, { ratchet: 3 }], [14, 'A#1', 1, 0.8]],
  [[0, 'D#1', 1, 1], [3, 'A#2', 1, 0.95], [4, 'G#2', 1, 0.7], [5, 'G2', 1, 0.8], [6, 'F2', 1, 0.7], [7, 'D#2', 1, 0.9], [9, 'D#1', 1, 0.45], [10, 'D#3', 1, 1], [12, 'C#3', 1, 0.8], [14, 'A#2', 1, 0.8, { ratchet: 2 }]],
  PRATFALL,
  [[0, 'D#1', 1, 1], [1, 'D#1', 1, 0.35], [2, 'D#2', 1, 0.95], [4, 'D#1', 1, 0.8], [5, 'D#1', 1, 0.35], [6, 'C#2', 1, 0.9], [8, 'D#1', 1, 0.85], [9, 'D#1', 1, 0.35], [10, 'A#1', 1, 0.9], [12, 'D#1', 1, 0.85], [13, 'G1', 1, 0.8], [14, 'G#1', 1, 0.85], [15, 'A1', 1, 0.9]],
  [[0, 'A#1', 1, 1], [2, 'A#2', 1, 0.95], [3, 'A2', 1, 0.8], [4, 'G#2', 1, 0.85], [5, 'G2', 1, 0.8], [6, 'F#2', 1, 0.85], [7, 'F2', 1, 0.8], [8, 'E2', 1, 0.85], [9, 'D#2', 1, 0.95], [12, 'D#1', 3, 1]],
  [[2, 'D#3', 1, 1], [3, 'D#3', 1, 0.5], [6, 'C#3', 1, 0.95], [7, 'C#3', 1, 0.5], [10, 'A#2', 1, 0.95], [11, 'A#2', 1, 0.5], [14, 'G2', 1, 1, { ratchet: 2 }]],
  bars(16, (step): Placed => [step, ['D#1', 'E1', 'F1', 'F#1', 'G1', 'G#1', 'A1', 'A#1', 'B1', 'C2', 'C#2', 'D2', 'D#2', 'E2', 'F2', 'F#2'][step], 1, step % 4 ? 0.7 : 1]),
];

// The clavinet clucks on the sixteenths the bass leaves, the quiet ones left to chance.
const cluck = (chord: string[]): Placed[] => [[2, chord, 1, 0.8], [4, chord.slice(1), 1, 0.35, { probability: 0.7 }], [6, chord, 1, 0.75], [9, chord, 1, 0.85], [10, chord.slice(1), 1, 0.4, { probability: 0.7 }], [13, chord, 1, 0.8, { strum: 0.06 }], [15, chord.slice(1), 1, 0.45]];
const CLAV: Placed[][] = [cluck(HOME), cluck(HOME)];
const BRIDGE_CHORDS = [FOUR, FOUR, FOUR, FOUR, HOME, HOME, FALL, TURN];
// The horns: a jab, a wait, two jabs, and a slide of semitones into the next round.
const HORNS: Placed[][] = [
  [[0, HOME, 1, 0.95], [10, HOME, 1, 0.8]], [],
  [[0, HOME, 1, 0.9], [3, HOME, 1, 0.7], [6, moved([[0, HOME]], 3)[0][1], 2, 0.95]],
  [[12, moved([[0, HOME]], -2)[0][1], 1, 0.8], [13, moved([[0, HOME]], -1)[0][1], 1, 0.85], [14, HOME, 2, 1]],
];
const organ = (chords: string[][]): Placed[][] => chords.map(chord => [[0, chord, 14, 0.55]]);

// The chicken: buk, buk, buk, ba-GAWK.
const BUK: Placed[] = [[0, 'A#4', 1, 0.6], [2, 'A#4', 1, 0.6], [4, 'A#4', 1, 0.65], [6, 'A4', 1, 0.6], [7, 'A#4', 1, 0.8, { slide: true }], [8, 'A#5', 3, 1, { slide: true }], [11, 'F5', 2, 0.7]];
const PECK: Placed[] = [[2, 'C#5', 1, 0.7], [3, 'C#5', 1, 0.5], [6, 'A#4', 1, 0.7], [7, 'A#4', 1, 0.5], [10, 'G4', 1, 0.75, { ratchet: 2 }], [12, 'F#4', 1, 0.7, { slide: true }], [13, 'G4', 3, 0.85]];
const STRUT: Placed[] = [[0, 'D#5', 2, 0.85], [3, 'C#5', 1, 0.7], [4, 'A#4', 2, 0.8], [7, 'G4', 1, 0.7], [8, 'A#4', 1, 0.8], [10, 'C#5', 1, 0.75, { slide: true }], [11, 'D5', 1, 0.75, { slide: true }], [12, 'D#5', 3, 0.95]];
const CHICKEN = [BUK, PECK, BUK, STRUT];

const HATS: Hits['closedHH'] = bars(16, (step): [number, number, number, number] => [step, step % 4 === 0 ? 0.5 : step % 2 ? 0.2 : 0.38, step === 11 ? 2 : 1, step % 2 ? 0.8 : 1]);
const BEAT: Hits = { kick: [[0, 1], [3, 0.6], [10, 0.9]], snare: [[4, 1], [7, 0.22], [9, 0.25], [12, 1], [15, 0.2, 1, 0.7]], closedHH: HATS, openHH: at(0.5, 14) };
const BEAT_2: Hits = { ...BEAT, kick: [[0, 1], [6, 0.7], [10, 0.9], [11, 0.55]] };
const COWBELL: Hits['extra1'] = at(0.6, 0, 4, 8, 12);
const SHAKE: Hits['extra2'] = bars(16, (step): [number, number] => [step, step % 4 === 2 ? 0.5 : 0.25]);
const CONGA: Hits['extra3'] = [[3, 0.5], [6, 0.7], [7, 0.5], [11, 0.45, 1, 0.7], [14, 0.65]];
const FILL: Hits = { kick: [0, 10], snare: [[4, 1], [8, 0.6], [9, 0.65], [11, 0.75], [12, 0.85, 2], [14, 1]], snare2: [[13, 0.8], [15, 0.9]], closedHH: at(0.4, 0, 4) };
const groove = (extra: Hits, crash = true): Hits[] => bars(8, bar => (bar === 7 ? { ...FILL, extra1: extra.extra1 } : { ...(bar % 2 ? BEAT_2 : BEAT), ...extra, ...(bar === 0 && crash ? { crash: [[0, 0.7]] } : {}) }));
const FULL = groove({ extra1: COWBELL, extra2: SHAKE, extra3: CONGA });
// The congas run up and down in pitch, a drum at a time.
const talking = perStep(8, 16, (bar, step) => (step === 3 || step === 11 ? -0.25 : step === 6 || step === 14 ? (bar % 2 ? 0.25 : 0.1) : step === 7 ? 0 : null));

const WAH = { filter: { frequency: 260, q: 5, envAmount: 0.65, keyTracking: 0.4, slope: 24 }, velocity: { amp: 0.8, filter: 0.9 } };

export const RUBBER_CHICKEN: SampleSong = {
  id: 'rubber-chicken', name: 'Rubber Chicken', genre: 'Funk',
  hint: 'Funk in E flat at 102 BPM, after the rubbery synth-bass funk of the late seventies: a bass line that lands on the one, pops up an octave, walks back by semitones and falls over every fourth bar, its filter opened by how hard each note is played; a clavinet clucking in the gaps, horn stabs, an organ, cowbell and talking congas on drum rows of their own; a squelchy lead that is plainly a chicken, a bass solo, an argument between the two, and a last chorus up a semitone',
  tempo: 102, kit: 'recorded', drumSwing: 0.14, drumVolume: 0.8, level: 0.43,
  lanes: [
    { preset: 'builtin-bass-rubber', name: 'Rubber Bass', swing: true, sound: { ...WAH, gain: 1.6, inserts: { drive: 0.25 }, fxSends: { reverb: 0, drive: 0.1 } } },
    { preset: 'builtin-keys-clav', name: 'Clucking Clav', swing: true, sound: { pan: -0.4, inserts: { tone: 0.2 }, fxSends: { phaser: 0.5, reverb: 0.1, delay: 0.05 } } },
    { preset: 'builtin-keys-brass', name: 'Horns', swing: true, sound: { pan: 0.3, fxSends: { reverb: 0.25, auxA: 0.1 } } },
    { preset: 'builtin-lead-squelch', name: 'The Chicken', swing: true, sound: { gain: 5, ...glide(0.06), pan: 0.1, fxSends: { delay: 0.2, reverb: 0.15, auxA: 0.2 } } },
    { preset: 'builtin-keys-organ', name: 'Organ', sound: { gain: 0.7, pan: -0.15, fxSends: { reverb: 0.25, chorus: 0.4 } } },
  ],
  rows: { extra1: { percType: 'cowbell', volume: 0.4, pan: 0.2 }, extra2: { percType: 'shaker', volume: 0.35, pan: -0.3 }, extra3: { percType: 'conga', volume: 0.55, pan: -0.2 } },
  drums: { kick: { reverbSend: 0 }, snare: { reverbSend: 0.6 } },
  drumSends: { reverb: 0.15, delay: 0 },
  effects: {
    delay: { enabled: true, feedback: 0.3, mix: 0.2, sync: '1/8d' },
    reverb: { enabled: true, kind: 'room', decay: 0.9, mix: 0.2, preDelay: 0.01 },
    phaser: { enabled: true, rate: 0.35, depth: 0.7, feedback: 0.4, mix: 0.4 },
    chorus: { enabled: true, mix: 0.3, depth: 0.5, rate: 5 },
    aux: [{ kind: 'echo', level: 0.4, main: 0.294, shape: 0.4, sync: '1/8' }, { kind: 'hall', level: 0.4, main: 1.8, shape: 0.4 }],
  },
  scenes: [
    // The bass on its own with a cowbell, its filter opening, then the drums fall in.
    { id: 'chicken-hatch', name: 'Hatch', color: 'blue', bars: 8, laneBars: { 1: 4 }, lanes: { 1: LINE },
      drums: bars(8, bar => (bar < 4 ? { extra1: COWBELL } : bar === 7 ? FILL : { kick: [0, 10], extra1: COWBELL, closedHH: HATS })),
      fx: { 'eq.low': points(STEPS, { 0: -6, 64: 0 }) }, fxRamps: ['eq.low'],
      drumAutomation: { closedHH: { tone: ramp(STEPS, 0.3, 0.7) } } },
    { id: 'chicken-peck', name: 'Peck', color: 'green', bars: 8, laneBars: { 1: 4, 2: 2 }, shares: { 1: 'line', 2: 'cluck' }, lanes: { 1: LINE, 2: CLAV }, drums: groove({ extra3: CONGA }),
      drumAutomation: { extra3: { tune: talking } } },
    { id: 'chicken-strut', name: 'Strut', color: 'teal', bars: 8, laneBars: { 3: 4, 5: 1 }, shares: { 1: 'line', 2: 'cluck', 3: 'horns' }, lanes: { 3: HORNS, 5: organ([HOME]) }, drums: FULL,
      drumAutomation: { extra3: { tune: talking } } },
    { id: 'chicken-cluck', name: 'Cluck', color: 'red', bars: 8, laneBars: { 4: 4 }, shares: { 1: 'line', 2: 'cluck', 3: 'horns', 4: 'chicken' }, lanes: { 4: CHICKEN }, drums: FULL,
      drumAutomation: { extra3: { tune: talking } } },
    // The bridge, up to A flat: the horns held, and the chicken resting its voice on a saxophone.
    { id: 'chicken-coop', name: 'Coop', color: 'violet', bars: 8,
      sounds: { 4: { preset: 'builtin-lead-tenor-sax', sound: { gain: 2.4, ...vibrato(0.12) } } },
      lanes: { 1: BRIDGE, 2: BRIDGE_CHORDS.map(cluck), 3: BRIDGE_CHORDS.map((chord, bar): Placed[] => (bar < 6 ? [[0, chord, 1, 0.85], [6, chord, 6, 0.6]] : [[0, chord, 12, 0.8]])), 5: organ(BRIDGE_CHORDS),
        4: [[[4, 'C5', 4, 0.8], [8, 'D#5', 4, 0.85], [12, 'C5', 4, 0.75]], [[0, 'A#4', 8, 0.8]], [[4, 'C5', 4, 0.8], [8, 'F#5', 6, 0.9]], [[0, 'F5', 4, 0.8], [4, 'D#5', 8, 0.8]],
          [[2, 'C#5', 4, 0.8], [6, 'A#4', 2, 0.7], [8, 'G4', 8, 0.8]], [], [[0, 'C#5', 6, 0.85], [6, 'D#5', 2, 0.8], [8, 'F#5', 8, 0.9]], [[0, 'F5', 8, 0.9], [8, 'D5', 8, 0.85]]] },
      drums: groove({ extra2: SHAKE }) },
    // The solo: drums thinned to a pulse, the clavinet's lane bubbling, the bass out in front.
    { id: 'chicken-headless', name: 'Headless', color: 'pink', bars: 8, laneBars: { 2: 1 },
      sounds: { 2: { preset: 'builtin-pluck-blip', sound: { ...arp('updown', '1/16', 0.3, 2) } } },
      lanes: { 1: SOLO, 2: [[[0, HOME, 16, 0.4]]] },
      drums: bars(8, bar => (bar === 7 ? { snare: bars(16, (step): [number, number] => [step, 0.25 + step * 0.045]), kick: [0, 4, 8, 12] } : { kick: [0, 10], snare: at(0.8, 4, 12), closedHH: at(0.35, 0, 2, 4, 6, 8, 10, 12, 14), extra1: at(0.4, 0, 8) })),
      drumAutomation: { snare: { tune: points(STEPS, { 0: 0, 112: -0.4, 127: 0.6 }) } },
      automation: { 1: { drive: ramp(STEPS, 0.2, 0.6), level: held(STEPS, 2.5) } } },
    // The argument: a bar each, then half a bar each, then both at once and a silence before the chorus.
    { id: 'chicken-standoff', name: 'Standoff', color: 'blue', bars: 8,
      lanes: {
        1: [HOOK, [], ANSWER, [], [[0, 'D#1', 1, 1], [3, 'D#2', 1, 0.95], [5, 'C#2', 1, 0.8], [6, 'D#2', 1, 0.9]], [[0, 'D#1', 1, 1], [3, 'G2', 1, 0.95], [5, 'F2', 1, 0.8], [6, 'D#2', 1, 0.9]], PRATFALL, [[0, 'D#1', 1, 1]]],
        4: [[], BUK, [], PECK, [[8, 'A#4', 1, 0.7], [10, 'A#4', 1, 0.7], [12, 'A#5', 3, 1]], [[8, 'A#4', 1, 0.7, { ratchet: 2 }], [10, 'A#4', 1, 0.8, { ratchet: 2 }], [12, 'C#6', 3, 1]], louder([BUK], 0.9)[0], [[0, 'D#5', 1, 1], [12, 'A#4', 1, 0.6], [13, 'A#4', 1, 0.7], [14, 'A#5', 2, 1]]],
      },
      drums: bars(8, bar => (bar < 7 ? { extra1: at(0.45, 0, 4, 8, 12), closedHH: at(0.25, 4, 12) } : { kick: [0], crash: [[0, 0.6]] })),
      fx: { 'delay.feedback': perStep(8, 16, (bar, step) => (bar === 7 && step >= 12 ? 0.75 : 0.3)) } },
    // Up a semitone, everybody in.
    { id: 'chicken-up', name: 'Up a Peg', color: 'red', bars: 8, laneBars: { 1: 4, 2: 2, 3: 4, 4: 4, 5: 1 },
      lanes: { 1: LINE.map(bar => moved(bar, 1)), 2: CLAV.map(bar => moved(bar, 1)), 3: HORNS.map(bar => moved(bar, 1)), 4: CHICKEN.map(bar => moved(bar, 1)), 5: organ([HOME]).map(bar => moved(bar, 1)) }, drums: FULL,
      drumAutomation: { extra3: { tune: talking } } },
    // Winding down, the bass falling over once more, a last hit, and the chicken has the final word.
    { id: 'chicken-roost', name: 'Roost', color: 'violet', bars: 8, tempo: 102, tempoTo: 84, laneBars: { 2: 2 },
      lanes: { 1: ([...LINE, HOOK, ANSWER, PRATFALL, [[0, 'D#1', 6, 1]]] as Placed[][]).map(bar => moved(bar, 1)), 2: louder(CLAV, 0.8).map(bar => moved(bar, 1)), 3: bars(8, (bar): Placed[] => (bar === 7 ? moved([[0, HOME, 4, 0.9]], 1) : [])),
        4: [[], [], [], [], [], [], [], [[8, 'B4', 1, 0.45], [10, 'B4', 1, 0.45], [12, 'B5', 3, 0.6]]] },
      mutes: { drums: ['extra2'] },
      drums: [...every(4, { ...BEAT, extra1: COWBELL }), ...every(2, { kick: [0, 10], snare: at(0.7, 4, 12), closedHH: at(0.3, 0, 4, 8, 12) }), { kick: [0], extra1: COWBELL }, { kick: [0], crash: [[0, 0.8]] }] },
  ],
  // 120 bars at 102 BPM, the last eight slowing to 84: four minutes and forty-four seconds.
  order: [['chicken-hatch', 1], ['chicken-peck', 2], ['chicken-strut', 1], ['chicken-cluck', 2], ['chicken-coop', 1], ['chicken-strut', 1], ['chicken-headless', 1], ['chicken-cluck', 1], ['chicken-standoff', 1], ['chicken-up', 3], ['chicken-roost', 1]],
};
