import type { Automation } from '../types';
import { transposeNote } from '../utils/midiExport';
import type { Hits, Placed, SampleSong, SongGuest } from './sampleSong';
import { FEATURED_GUESTS } from './guests';
import { HALCYON_GATE } from './songs/halcyonGate';
import { VELVET_FILTER } from './songs/velvetFilter';
import { HARBOUR_STATIC } from './songs/harbourStatic';
import { PAPER_CLICKS } from './songs/paperClicks';

// The songs offered on an empty project, each in another style and each showing off other parts of
// the app: time signatures, the recorded instruments, strummed and inverted chords, swing, the
// arpeggiator, the lanes' own effects, the aux buses, automation, instruments that change between
// scenes and, in two, a guest instrument. Every song plays all five lanes and lasts at least two minutes. Steps are sixteenths of the bar from 0; a bar of 3/4 or 6/8 has
// 12, 5/4 20, 7/8 14 and 12/8 24.

const up = (note: string, semitones: number) => transposeNote(note, semitones) ?? note;
const strum = (amount: number) => ({ strum: amount });
// A value for every step of a scene, from one level to another, or held.
const ramp = (steps: number, from: number, to: number): Array<number | null> => Array.from({ length: steps }, (_, index) => Number((from + (to - from) * index / Math.max(1, steps - 1)).toFixed(3)));
const held = (steps: number, value: number): Array<number | null> => Array(steps).fill(value);
// A drum's automation (a value or nothing for every step of the scene's drum grid): `segment` has
// values from one step on and nothing elsewhere, `perStep` asks each step of each bar (`per` steps)
// what it is. A hit on a step without a value plays with the drum's own setting.
const segment = (total: number, start: number, values: Array<number | null>): Array<number | null> => Array.from({ length: total }, (_, step) => values[step - start] ?? null);
const perStep = (bars: number, per: number, value: (bar: number, step: number) => number | null): Array<number | null> => Array.from({ length: bars * per }, (_, index) => value(Math.floor(index / per), index % per));
// A drum's send that is low except on the last hit of a phrase, which rings out.
const tail = (bars: number, per: number, hits: number[], phrase: number, base: number): Array<number | null> =>
  perStep(bars, per, (bar, step) => (hits.includes(step) ? (bar % phrase === phrase - 1 && step === hits[hits.length - 1] ? 1 : base) : null));
// A slow vibrato on the second LFO, in semitones at its widest.
const vibrato = (depth: number, rate = 5.5) => ({ lfo2: { enabled: true, target: 'vibrato', waveform: 'sine', rate, depth, sync: false, retrigger: true } });
const glide = (seconds: number) => ({ portamento: { enabled: true, glide: seconds, fingered: false, speed: false } });
// Four bars played twice, for an eight-bar scene.
const twice = <T>(bars: T[]): T[] => [...bars, ...bars];
// A bar of notes moved up or down, chords and all.
const moved = (bar: Placed[], semitones: number): Placed[] => bar.map(([step, notes, ...rest]): Placed => [step, Array.isArray(notes) ? notes.map(note => up(note, semitones)) : up(notes, semitones), ...rest]);
const chordBars = (chords: string[][], length: number, velocity: number): Placed[][] => chords.map((chord): Placed[] => [[0, chord, length, velocity]]);
const BARS_8 = 8 * 16;
// The address of one of the guest instruments offered by name, which a song may play.
const featured = (name: string) => FEATURED_GUESTS.find(guest => guest.name === name)!.url;

// ---------------------------------------------------------------- Night Circuit (dark synthwave, 4/4)
// F minor at 104 BPM, after the darker side of synthwave: a Pro One bass pulsing in sixteenths and
// pushed down by every kick (its duck), a Juno running the chords through its arpeggiator, an OB pad,
// an MS-20 lead screaming through the overdrive, and OB brass stabbing the off-beats. The chords are
// F minor, D flat, B flat minor and C major, the harmonic minor's dominant; the bridge turns to G
// flat, a half step above home.

const CIRCUIT_ROOTS = ['F2', 'C#2', 'A#1', 'C2'];
const CIRCUIT_PADS = [['F3', 'G#3', 'C4'], ['F3', 'G#3', 'C#4'], ['F3', 'A#3', 'C#4'], ['E3', 'G3', 'C4']];
const CIRCUIT_ARPS = CIRCUIT_PADS.map(chord => chord.map(note => up(note, 12)));
const UNDERTOW_ROOTS = ['F#2', 'C#2', 'D#2', 'C2'];
const UNDERTOW_PADS = [['F#3', 'A#3', 'C#4'], ['F3', 'G#3', 'C#4'], ['D#3', 'F#3', 'A#3'], ['E3', 'G3', 'C4']];
const UNDERTOW_ARPS = UNDERTOW_PADS.map(chord => chord.map(note => up(note, 12)));
// Sixteen pulses a bar, the first of each beat the hardest, and the octave on the last but one.
const pulse = (root: string): Placed[] => Array.from({ length: 16 }, (_, step): Placed => [step, step === 14 ? up(root, 12) : root, 1, step % 4 === 0 ? 1 : 0.7]);
const stabs = (chords: string[][]) => chords.map((chord): Placed[] => [[6, chord.map(note => up(note, 12)), 2, 0.75], [14, chord.map(note => up(note, 12)), 2, 0.85]]);
const RUN_TUNE: Placed[][] = [
  [[0, 'C5', 2], [2, 'G#4', 2], [4, 'F4', 4], [8, 'G4', 2], [10, 'G#4', 2], [12, 'C5', 4]],
  [[0, 'C#5', 6], [6, 'C5', 2], [8, 'G#4', 6], [14, 'F4', 2]],
  [[0, 'F4', 2], [2, 'G#4', 2], [4, 'A#4', 4], [8, 'C#5', 4], [12, 'C5', 2], [14, 'A#4', 2]],
  [[0, 'C5', 8], [8, 'E4', 4], [12, 'G4', 4]],
];
// The same tune an octave's reach higher, for the climb.
const HIGH_TUNE: Placed[][] = [
  [[0, 'F5', 4], [4, 'D#5', 2], [6, 'C5', 2], [8, 'G#4', 4], [12, 'C5', 4]],
  [[0, 'C#5', 4], [4, 'F5', 4], [8, 'G#5', 6], [14, 'F5', 2]],
  [[0, 'F5', 2], [2, 'C#5', 2], [4, 'A#4', 4], [8, 'C#5', 2], [10, 'F5', 2], [12, 'A#5', 4]],
  [[0, 'G5', 8], [8, 'E5', 4], [12, 'C5', 4]],
];
const UNDERTOW_TUNE: Placed[][] = [[[0, 'C#5', 16, 0.7]], [[0, 'C#5', 8, 0.7], [8, 'F5', 8, 0.7]], [[0, 'F#5', 16, 0.75]], [[0, 'E5', 8, 0.75], [8, 'G5', 8, 0.8]]];
const HATS16: Array<[number, number]> = Array.from({ length: 16 }, (_, step): [number, number] => [step, step % 4 === 0 ? 0.5 : step % 2 === 0 ? 0.35 : 0.22]);
// The same hats with the quietest ones left to chance, so no two bars are quite alike.
const LOOSE_HATS16 = HATS16.map(([step, velocity]): [number, number, number, number] => [step, velocity, 1, step % 2 ? 0.7 : 1]);
const CIRCUIT_BEAT: Hits = { kick: [0, 4, 8, 12], clap: [4, 12], closedHH: LOOSE_HATS16, openHH: [[14, 0.5]] };
const CIRCUIT_DRIVE: Hits = { ...CIRCUIT_BEAT, snare: [[4, 0.8], [12, 0.8]] };
const CIRCUIT_FILL: Hits = { ...CIRCUIT_DRIVE, snare2: [[12, 0.8], [13, 0.85]], ride: [[14, 0.9], [15, 0.95]], openHH: [] };
const CIRCUIT_SWEEP: Hits = { closedHH: HATS16, openHH: [[14, 0.5]], snare: [[12, 0.4], [13, 0.5], [14, 0.6], [15, 0.7]] };
const circuitBars = (beat: Hits, crashes: number[]): Hits[] => Array.from({ length: 8 }, (_, bar) => (bar === 7 ? CIRCUIT_FILL : crashes.includes(bar) ? { ...beat, crash: [0] } : beat));

const NIGHT_CIRCUIT: SampleSong = {
  id: 'night-circuit', name: 'Night Circuit', genre: 'Dark synthwave',
  hint: 'Dark synthwave in F minor at 104 BPM on five named lanes: a pulsing Pro One bass ducked by the kick, a Juno through its arpeggiator, an OB pad with a slow second layer, an MS-20 lead gliding through the overdrive with a vibrato, OB brass stabs, and hats left partly to chance',
  tempo: 104, kit: 'punchy-modern', drumVolume: 0.42, level: 0.59,
  lanes: [
    { preset: 'builtin-bass-pro', name: 'Pulse Bass', octaveShift: -1, sound: { duck: 0.5, fxSends: { reverb: 0 } } },
    // Played harder, brighter: the velocity opens the filter by a modulation route.
    { preset: 'builtin-keys-juno', name: 'Arp', sound: { arpeggiator: { enabled: true, mode: 'up', rate: '1/16', gate: 0.5, octaves: 2 }, modMatrix: [{ source: 'velocity', destination: 'filter', depth: 0.3 }], fxSends: { reverb: 0.2, auxA: 0.3 } } },
    { preset: 'builtin-pad-ob', name: 'Night Pad', sound: { duck: 0.35, layer: { enabled: true, mix: 0.35, detune: 12, brightness: -1, attack: 0.8, width: 0.8 }, inserts: { chorus: { mix: 0.35, depth: 0.55, rate: 0.83 } }, fxSends: { reverb: 0.4 } } },
    { preset: 'builtin-lead-ms', name: 'Screamer', octaveShift: 1, sound: { ...glide(0.06), ...vibrato(0.25), fxSends: { drive: 0.45, reverb: 0.25, auxA: 0.35 } } },
    { preset: 'builtin-keys-ob', name: 'Brass Stabs', sound: { fxSends: { reverb: 0.3 } } },
  ],
  effects: {
    drive: { enabled: true, amount: 0.5, tone: 0.55, kind: 'overdrive' },
    delay: { enabled: true, time: 0.43, feedback: 0.45, mix: 0.25, sync: '1/8d', color: 0.4, wow: 0.1 },
    reverb: { enabled: true, kind: 'hall', decay: 3.5, mix: 0.3, preDelay: 0.02, damping: 0.35 },
    aux: [{ kind: 'echo', level: 0.55, main: 0.43, shape: 0.45, sync: '1/8d' }, { kind: 'hall', level: 0.8, main: 4, shape: 0.35 }],
  },
  scenes: [
    // The arpeggio alone, its filter opening; the pad underneath, the hats coming in, the lead far off.
    { id: 'circuit-ignition', name: 'Ignition', color: 'blue', bars: 8,
      lanes: { 2: twice(chordBars(CIRCUIT_ARPS, 16, 0.8)), 3: twice(chordBars(CIRCUIT_PADS, 16, 0.55)), 4: [[], [], [], [], ...['C5', 'C#5', 'C#5', 'C5'].map((note): Placed[] => [[0, note, 16, 0.5]])] },
      drums: [{}, {}, {}, {}, { closedHH: HATS16 }, { closedHH: HATS16 }, { closedHH: HATS16 }, CIRCUIT_SWEEP],
      // The hats brighten with the arpeggio's filter, and the last four snares climb into the Pulse.
      drumAutomation: { closedHH: { tone: ramp(BARS_8, 0.3, 0.95) }, snare: { tune: segment(BARS_8, 124, [-0.3, -0.1, 0.2, 0.5]) } },
      automation: { 2: { cutoff: ramp(BARS_8, 300, 5000) }, 4: { auxBSend: held(BARS_8, 0.7) } } },
    { id: 'circuit-pulse', name: 'Pulse', color: 'violet', bars: 8,
      lanes: { 1: twice(CIRCUIT_ROOTS.map(pulse)), 2: twice(chordBars(CIRCUIT_ARPS, 16, 0.8)), 3: twice(chordBars(CIRCUIT_PADS, 16, 0.6)), 5: [[], [], [], [], ...stabs(CIRCUIT_PADS)] },
      drums: circuitBars(CIRCUIT_BEAT, []) },
    { id: 'circuit-run', name: 'Run', color: 'red', bars: 8,
      lanes: { 1: twice(CIRCUIT_ROOTS.map(pulse)), 2: twice(chordBars(CIRCUIT_ARPS, 16, 0.8)), 3: twice(chordBars(CIRCUIT_PADS, 16, 0.6)), 4: twice(RUN_TUNE), 5: twice(stabs(CIRCUIT_PADS)) },
      // The snare is dry until the last of every four bars, which rings out into the reverb.
      drums: circuitBars(CIRCUIT_DRIVE, [0]), drumAutomation: { snare: { reverbSend: tail(8, 16, [4, 12], 4, 0.25) } } },
    // A half step up to G flat, down through E flat minor to C: the lead held, its echo growing, no kick.
    // The lead turns hollow and soft for the held tune, and the brass becomes voices.
    { id: 'circuit-undertow', name: 'Undertow', color: 'teal', bars: 8,
      sounds: { 4: { preset: 'builtin-lead-ms-hollow', sound: { ...glide(0.1), ...vibrato(0.2, 4.5) } }, 5: { preset: 'builtin-pad-m1-voices' } },
      lanes: { 1: twice(UNDERTOW_ROOTS.map((root): Placed[] => [[0, root, 16, 0.8]])), 2: twice(chordBars(UNDERTOW_ARPS, 16, 0.7)), 3: twice(chordBars(UNDERTOW_PADS, 16, 0.6)), 4: twice(UNDERTOW_TUNE), 5: [[], [], [], [], [], [], [], [[0, CIRCUIT_PADS[3].map(note => up(note, 12)), 16, 0.6]]] },
      drums: [...Array<Hits>(4).fill({ closedHH: HATS16.filter(([step]) => step % 2 === 0) }), { closedHH: HATS16 }, { closedHH: HATS16 }, { closedHH: HATS16 }, CIRCUIT_SWEEP],
      automation: { 4: { auxASend: ramp(BARS_8, 0.2, 0.75) }, 3: { cutoff: held(BARS_8, 1200) } } },
    // The lead an octave's reach higher, dirtier and brighter as the section goes on.
    // The arpeggio moves to a Polysix running up and down.
    { id: 'circuit-overdrive', name: 'Overdrive', color: 'pink', bars: 8,
      sounds: { 2: { preset: 'builtin-keys-polysix', sound: { gain: 1.6, arpeggiator: { enabled: true, mode: 'updown', rate: '1/16', gate: 0.55, octaves: 2 }, modMatrix: [{ source: 'velocity', destination: 'filter', depth: 0.3 }] } } },
      lanes: { 1: twice(CIRCUIT_ROOTS.map(pulse)), 2: twice(chordBars(CIRCUIT_ARPS, 16, 0.85)), 3: twice(chordBars(CIRCUIT_PADS, 16, 0.65)), 4: [...RUN_TUNE, ...HIGH_TUNE], 5: twice(stabs(CIRCUIT_PADS)) },
      drums: circuitBars(CIRCUIT_DRIVE, [0, 4]),
      // The snare tightens upward and the hats open their tone as the lead gets dirtier.
      drumAutomation: { snare: { tune: ramp(BARS_8, -0.15, 0.4) }, closedHH: { tone: ramp(BARS_8, 0.55, 1) } },
      automation: { 4: { drive: ramp(BARS_8, 0.1, 0.7), cutoff: ramp(BARS_8, 2500, 9000) } } },
    // The arpeggio closes again and fades; the pad is last.
    { id: 'circuit-shutdown', name: 'Shutdown', color: 'blue', bars: 8,
      lanes: { 1: [CIRCUIT_ROOTS.map(pulse)[0], [], [], [], [], [], [], []], 2: twice(chordBars(CIRCUIT_ARPS, 16, 0.7)), 3: twice(chordBars(CIRCUIT_PADS, 16, 0.5)), 4: [[[0, 'C5', 16, 0.6]], [], [], [], [], [], [], []] },
      drums: [{ kick: [[0, 0.8]], closedHH: HATS16 }, { kick: [[0, 0.6]], closedHH: HATS16 }, { kick: [[0, 0.4]] }, {}, {}, {}, {}, {}],
      // The hats go dull as the machine shuts down.
      drumAutomation: { closedHH: { tone: ramp(BARS_8, 0.9, 0.2) } },
      automation: { 2: { cutoff: ramp(BARS_8, 5000, 300) }, 3: { cutoff: ramp(BARS_8, 2500, 300) } } },
  ],
  // 72 bars at 104 BPM: two minutes and 46 seconds.
  order: [['circuit-ignition', 1], ['circuit-pulse', 1], ['circuit-run', 2], ['circuit-undertow', 1], ['circuit-overdrive', 2], ['circuit-run', 1], ['circuit-shutdown', 1]],
};

// ---------------------------------------------------------------- Downtown Wah (acid jazz, after On the Corner)
// Acid jazz after Miles Davis's electric records of the early seventies: one G minor vamp nearly all
// the way through, an electric bass going round the same syncopated riff, a guitar and a Rhodes
// chopping through wahs (an LFO sweeping each one's filter), a Hammond holding the chords, and a
// trumpet through its own wah that plays a few notes and leaves a lot of room. The drums are busy
// funk: sixteenth hats with the quiet ones left to chance, ghost notes on the snare, congas, bongos
// and a tambourine all the way through (the toms' and the clap's lanes), a fill every other bar and
// a bigger one down the bongos and congas every fourth. Between, a 6/8 conga break, and a bridge up to C.

// How far each chord's riff is moved from G's.
const WAH_SHIFT: Record<string, number> = { Gm: 0, C: 5, D: 7 };
const WAH_KEYS: Record<string, string[]> = { Gm: ['A#3', 'D4', 'F4', 'A4'], C: ['A#3', 'E4', 'G4', 'D5'], D: ['F#3', 'C4', 'F4'] };
const WAH_CHOPS: Record<string, string[]> = { Gm: ['G3', 'A#3', 'D4'], C: ['G3', 'C4', 'E4'], D: ['F#3', 'C4', 'D4'] };
const WAH_VAMP = ['Gm', 'Gm', 'Gm', 'C', 'Gm', 'Gm', 'Gm', 'C'];
const WAH_BRIDGE = ['C', 'C', 'C', 'D', 'C', 'C', 'D', 'D'];
// The riff, two bars of it, the second answering the first.
const RIFF_A: Placed[] = [[0, 'G1', 2, 1], [3, 'G2', 1, 0.8], [4, 'A#1', 2, 0.85], [6, 'C2', 1, 0.8], [7, 'C#2', 1, 0.7], [8, 'D2', 2, 0.95], [11, 'F2', 1, 0.75], [12, 'G2', 1, 0.85], [14, 'D2', 1, 0.7], [15, 'F1', 1, 0.75]];
const RIFF_B: Placed[] = [[0, 'G1', 2, 1], [3, 'G2', 1, 0.8], [4, 'A#1', 2, 0.85], [6, 'C2', 2, 0.8], [10, 'D2', 1, 0.9], [11, 'F2', 1, 0.7], [12, 'G2', 2, 0.85], [14, 'A#2', 1, 0.75], [15, 'A2', 1, 0.7]];
const wahBass = (chords: string[]) => chords.map((name, bar) => moved(bar % 2 ? RIFF_B : RIFF_A, WAH_SHIFT[name]));
const wahKeys = (chords: string[]) => chords.map((name, bar): Placed[] => {
  const chord = WAH_KEYS[name];
  return [[0, chord, 3, 0.75], [6, chord, 2, 0.6], [10, chord, 2, bar % 2 ? 0.7 : 0.55], [14, chord, 2, 0.65]];
});
// The guitar's scratch: quiet chops between the beats, louder ones before them.
const wahGuitar = (chords: string[]) => chords.map((name): Placed[] => [1, 2, 5, 6, 9, 10, 13, 14].map((step): Placed => [step, WAH_CHOPS[name], 1, step % 4 === 2 ? 0.8 : 0.4]));
const wahOrgan = (chords: string[]) => chordBars(chords.map(name => WAH_KEYS[name].map(note => up(note, -12))), 16, 0.4);
const TRUMPET: Placed[][] = [
  [[4, 'D5', 2, 0.85], [6, 'D5', 1, 0.7], [8, 'F5', 4, 0.9]],
  [[0, 'E5', 2, 0.8], [2, 'D5', 6, 0.85]],
  [],
  [[10, 'A#4', 2, 0.75], [12, 'C5', 2, 0.8], [14, 'D5', 2, 0.85]],
  [[0, 'G5', 6, 0.95], [8, 'F5', 2, 0.8], [10, 'D5', 2, 0.75], [12, 'F5', 4, 0.85]],
  [[0, 'E5', 3, 0.8], [4, 'D5', 4, 0.8], [12, 'A#4', 4, 0.75]],
  [[2, 'G4', 2, 0.7], [4, 'A#4', 2, 0.75], [6, 'C5', 2, 0.8], [8, 'C#5', 2, 0.85], [10, 'D5', 6, 0.9]],
  [],
];
const TRUMPET_BRIDGE: Placed[][] = twice([
  [[0, 'G5', 8, 0.9], [8, 'E5', 4, 0.8], [12, 'A#4', 4, 0.75]],
  [],
  [[4, 'C5', 2, 0.75], [6, 'D5', 2, 0.8], [8, 'E5', 2, 0.85], [10, 'G5', 6, 0.9]],
  [[0, 'F#5', 4, 0.85], [6, 'D5', 2, 0.75], [8, 'C5', 8, 0.8]],
]);

// The groove: the kick's syncopations and the ghost notes come and go by chance. The low tom's lane is a
// conga, the high tom's a bongo and the clap's a tambourine.
const FUNK_HATS: Array<[number, number, number?, number?]> = Array.from({ length: 16 }, (_, step): [number, number, number, number] => [step, step % 4 === 0 ? 0.5 : step % 2 === 0 ? 0.38 : 0.25, 1, step % 2 ? 0.75 : 1]).filter(([step]) => step !== 14);
const FUNK: Hits = {
  kick: [[0, 1], [3, 0.6, 1, 0.6], [6, 0.8], [10, 0.9], [11, 0.5, 1, 0.5]],
  snare: [[2, 0.22, 1, 0.6], [4, 0.95], [7, 0.25, 1, 0.7], [9, 0.22, 1, 0.6], [12, 0.95], [15, 0.28, 1, 0.7]],
  closedHH: FUNK_HATS, openHH: [[14, 0.45]],
  snare2: [[1, 0.5], [3, 0.6], [8, 0.45], [11, 0.6], [13, 0.5], [14, 0.55, 1, 0.7]],
  ride: [[6, 0.45, 1, 0.6], [9, 0.4, 1, 0.5]],
  clap: [[2, 0.35, 1, 0.8], [4, 0.5], [6, 0.35, 1, 0.8], [10, 0.35, 1, 0.8], [12, 0.5], [14, 0.35, 1, 0.8]],
};
// A fill on the last beat, and a bigger one down the toms over the last two.
const SHORT_FILL: Hits = { ...FUNK, snare: [[2, 0.22, 1, 0.6], [4, 0.95], [7, 0.25, 1, 0.7], [12, 0.9], [13, 0.5], [14, 0.7, 2], [15, 0.85, 2]], ride: [[13, 0.7]], openHH: [] };
const BIG_FILL: Hits = {
  kick: [[0, 1], [3, 0.6], [6, 0.8]], snare: [[4, 0.95], [7, 0.3], [11, 0.7], [15, 1, 3]], closedHH: FUNK_HATS.filter(([step]) => step < 8), clap: FUNK.clap?.filter(hit => (Array.isArray(hit) ? hit[0] : hit) < 8),
  ride: [[8, 0.8], [9, 0.75], [10, 0.85, 2]], snare2: [[12, 0.85], [13, 0.8], [14, 0.9, 2]],
};
const funkBars = (crash = true): Hits[] => [crash ? { ...FUNK, crash: [0] } : FUNK, SHORT_FILL, FUNK, BIG_FILL, FUNK, SHORT_FILL, FUNK, BIG_FILL];
// The conga break in 6/8: the congas, the bongos answering, a run down them at the end of every four bars.
const CONGA_SIX: Hits = {
  snare2: [[0, 0.8], [2, 0.5], [3, 0.6], [5, 0.5], [6, 0.8], [8, 0.5], [9, 0.6], [11, 0.5, 1, 0.7]],
  ride: [[1, 0.4, 1, 0.5], [4, 0.6], [7, 0.45, 1, 0.5], [10, 0.7]], clap: [[0, 0.4], [3, 0.35], [6, 0.4], [9, 0.35]],
  closedHH: [0, 2, 4, 6, 8, 10].map((step): [number, number] => [step, step % 6 === 0 ? 0.45 : 0.3]), kick: [[0, 0.9], [6, 0.7], [9, 0.4, 1, 0.5]],
};
const CONGA_RUN: Hits = { ...CONGA_SIX, ride: [[6, 0.8], [7, 0.8]], snare2: [[8, 0.85], [9, 0.85], [10, 0.9, 2]], snare: [[11, 1, 3]] };
const congaBars: Hits[] = [{ ...CONGA_SIX, crash: [0] }, CONGA_SIX, CONGA_SIX, CONGA_RUN, CONGA_SIX, CONGA_SIX, CONGA_SIX, CONGA_RUN];
const CONGA_BASS: Placed[] = [[0, 'G1', 3, 1], [3, 'G2', 1, 0.8], [4, 'A#1', 2, 0.85], [6, 'C2', 3, 0.9], [9, 'D2', 1, 0.8], [10, 'F2', 2, 0.85]];
const congaGuitar: Placed[] = [2, 4, 8, 10].map((step): Placed => [step, WAH_CHOPS.Gm, 1, step % 6 === 4 ? 0.75 : 0.45]);
// A wah: the first LFO sweeping the filter, and the filter's envelope opening it on each note.
const wah = (rate: number, depth: number) => ({ lfo1: { enabled: true, target: 'filter', waveform: 'triangle', rate, depth, sync: false, retrigger: true }, modMatrix: [{ source: 'filterEnv', destination: 'filter', depth: 0.3 }] });

const DOWNTOWN_WAH: SampleSong = {
  id: 'downtown-wah', name: 'Downtown Wah', genre: 'Acid jazz',
  hint: 'Acid jazz after Miles Davis\'s electric records of the early seventies, at 112 BPM: one G minor vamp, an electric bass going round its riff, a guitar and a Rhodes chopping through wahs swept by an LFO, a Hammond, a trumpet through a wah leaving a lot of room, busy funk drums with ghost notes left to chance, congas, bongos and a tambourine, a fill every other bar and a bigger one every fourth, a 6/8 conga break and a bridge to C',
  tempo: 112, kit: 'recorded', drumVolume: 0.6, level: 0.52,
  lanes: [
    { preset: 'builtin-bass-rubber', name: 'Electric Bass', sound: { duck: 0.15, fxSends: { reverb: 0 } } },
    { preset: 'builtin-grand-piano', name: 'Rhodes', sound: { gain: 0.7, ...wah(1.8, 0.4), inserts: { drive: 0.2, chorus: { mix: 0.3, depth: 0.4, rate: 0.6 } }, pan: 0.2, fxSends: { reverb: 0.25 } } },
    { preset: 'builtin-keys-clav', name: 'Wah Guitar', sound: { ...wah(3.7, 0.55), pan: -0.35, fxSends: { reverb: 0.15, auxA: 0.15 } } },
    { preset: 'builtin-lead-cs80', name: 'Wah Trumpet', sound: { gain: 1.7, ...wah(2.2, 0.35), ...glide(0.05), inserts: { tone: 0.15 }, fxSends: { reverb: 0.3, auxA: 0.35, auxB: 0.2 } } },
    { preset: 'builtin-keys-organ', name: 'Hammond', sound: { gain: 0.7, inserts: { drive: 0.25 }, fxSends: { reverb: 0.2 } } },
  ],
  drums: {
    snare2: { percType: 'conga', volume: 0.75, pan: 0.3 }, ride: { percType: 'bongo', volume: 0.65, pan: -0.3 }, clap: { percType: 'tambourine', volume: 0.45, pan: 0.15 },
    snare: { volume: 0.75 }, closedHH: { volume: 0.55, reverbSend: 0.4, pan: -0.15 }, kick: { reverbSend: 0 },
  },
  drumSends: { reverb: 0.25 },
  effects: {
    reverb: { enabled: true, kind: 'room', decay: 1.2, mix: 0.25, preDelay: 0.01, damping: 0.45 },
    aux: [{ kind: 'echo', level: 0.55, main: 0.402, shape: 0.5, sync: '1/8d' }, { kind: 'hall', level: 0.75, main: 2.5, shape: 0.4 }],
  },
  scenes: [
    // The drums and the congas alone, the bass coming in halfway.
    // The tambourine swells in from nothing.
    { id: 'wah-street', name: 'Street', color: 'blue', bars: 8, lanes: { 1: [[], [], [], [], ...wahBass(WAH_VAMP).slice(4)] }, drums: funkBars(false),
      drumAutomation: { clap: { volume: ramp(BARS_8, 0.12, 0.45) } } },
    { id: 'wah-vamp', name: 'Vamp', color: 'violet', bars: 8, lanes: { 1: wahBass(WAH_VAMP), 3: wahGuitar(WAH_VAMP) }, drums: funkBars() },
    { id: 'wah-keys', name: 'Keys', color: 'green', bars: 8, lanes: { 1: wahBass(WAH_VAMP), 2: wahKeys(WAH_VAMP), 3: wahGuitar(WAH_VAMP), 5: wahOrgan(WAH_VAMP) }, drums: funkBars(),
      automation: { 5: { level: ramp(BARS_8, 0.6, 2) } } },
    // The snare stays dry, and only the last stroke of each fill, the bigger ones most of all, rings out into the room.
    { id: 'wah-trumpet', name: 'Trumpet', color: 'red', bars: 8, lanes: { 1: wahBass(WAH_VAMP), 2: wahKeys(WAH_VAMP), 3: wahGuitar(WAH_VAMP), 4: TRUMPET, 5: wahOrgan(WAH_VAMP) }, drums: funkBars(),
      drumAutomation: { snare: { reverbSend: perStep(8, 16, (bar, step) => (step === 15 && bar % 2 ? (bar % 4 === 3 ? 1 : 0.6) : 0.15)) } } },
    // In six: the congas and the toms, the bass and the guitar going round, the trumpet's few notes.
    { id: 'wah-congas', name: 'Conga Break', color: 'pink', signature: '6/8', bars: 8,
      // An acoustic guitar in place of the wah for the break.
      sounds: { 3: { preset: 'builtin-pluck-nylon', sound: { inserts: { tone: 0.1 } } } },
      lanes: { 1: Array<Placed[]>(8).fill(CONGA_BASS), 3: Array<Placed[]>(8).fill(congaGuitar), 4: [[], [], [[0, 'D5', 6, 0.8], [6, 'F5', 6, 0.85]], [], [], [], [[0, 'G5', 12, 0.9]], []] },
      // The bongos travel across the stereo field over the break, the conga a little the other way.
      drumAutomation: { ride: { pan: ramp(8 * 12, -0.7, 0.7) }, snare2: { pan: ramp(8 * 12, 0.5, 0.1) } },
      drums: congaBars, automation: { 4: { auxASend: held(8 * 12, 0.6) } } },
    // A tenor sax takes the bridge's line from the trumpet.
    { id: 'wah-bridge', name: 'Bridge', color: 'teal', bars: 8, sounds: { 4: { preset: 'builtin-lead-tenor-sax', sound: { ...glide(0.04), gain: 2 } } }, lanes: { 1: wahBass(WAH_BRIDGE), 2: wahKeys(WAH_BRIDGE), 3: wahGuitar(WAH_BRIDGE), 4: TRUMPET_BRIDGE, 5: wahOrgan(WAH_BRIDGE) }, drums: funkBars() },
    // The keys and the trumpet go; the groove plays out and the drums have the last word.
    { id: 'wah-out', name: 'Out', color: 'blue', bars: 8, lanes: { 1: wahBass(WAH_VAMP).slice(0, 6).concat([[], []]), 3: wahGuitar(WAH_VAMP).slice(0, 4).concat([[], [], [], []]), 5: [...wahOrgan(WAH_VAMP).slice(0, 2), [], [], [], [], [], []] },
      drums: [...funkBars().slice(0, 6), BIG_FILL, { kick: [[0, 1]], crash: [0], snare: [[0, 0.9]] }],
      // The hats fade out under the groove.
      drumAutomation: { closedHH: { volume: ramp(BARS_8, 0.55, 0.12) } } },
  ],
  // 64 bars of 4/4 and 8 of 6/8 at 112 BPM: two minutes and 30 seconds.
  order: [['wah-street', 1], ['wah-vamp', 1], ['wah-keys', 1], ['wah-trumpet', 2], ['wah-congas', 1], ['wah-bridge', 1], ['wah-trumpet', 1], ['wah-out', 1]],
};

// ---------------------------------------------------------------- Late Study (lo-fi hip hop, 4/4)
// D minor, swung: the drums by their Swing knob and the keys and bass by their lanes' Swing. A
// two-five-one into the four (E half-diminished, A7 flat nine, D minor nine, G minor nine) on an FM
// electric piano made dusty by its own drive, tone and chorus; a felt piano with the tune; bells
// answering through a tape echo; a breathy pad; and a bridge to B flat.

const LOFI_CHORDS = [['E3', 'G3', 'A#3', 'D4'], ['G3', 'A#3', 'C#4', 'E4'], ['F3', 'A3', 'C4', 'E4'], ['F3', 'A#3', 'D4', 'A4']];
const LOFI_ROOTS = ['E2', 'A1', 'D2', 'G2'];
const LOFI_BRIDGE = [['A3', 'D4', 'F4'], ['G3', 'C4', 'E4'], ['F3', 'A#3', 'D4', 'A4'], ['G3', 'A#3', 'C#4', 'E4']];
const LOFI_BRIDGE_ROOTS = ['A#1', 'A1', 'G1', 'A1'];
const lofiKeys = (chords: string[][]) => twice(chords.map((chord): Placed[] => [[0, chord, 6, 0.6, strum(1 / 8)], [7, chord, 6, 0.45, strum(1 / 8)]]));
const lofiBass = (roots: string[]) => twice(roots.map((root): Placed[] => [[0, root, 5, 0.85], [7, root, 2, 0.6], [10, up(root, 7), 2, 0.6], [14, up(root, 12), 1, 0.5]]));
const lofiPad = (chords: string[][]) => twice(chordBars(chords.map(chord => chord.map(note => up(note, 12))), 16, 0.35));
const LOFI_TUNE: Placed[][] = [
  [[2, 'D5', 2, 0.7], [4, 'A#4', 4, 0.65], [10, 'G4', 2, 0.6], [12, 'A4', 4, 0.65]],
  [[0, 'C#5', 6, 0.7], [8, 'A#4', 2, 0.6], [10, 'G4', 2, 0.55], [12, 'E4', 4, 0.6]],
  [[0, 'F4', 2, 0.6], [2, 'A4', 2, 0.65], [4, 'E5', 6, 0.75], [12, 'D5', 4, 0.65]],
  [[0, 'A#4', 6, 0.7], [8, 'A4', 4, 0.6], [12, 'F4', 4, 0.55]],
  [[0, 'G4', 2, 0.6], [2, 'A#4', 2, 0.65], [4, 'D5', 4, 0.7], [10, 'E5', 2, 0.6], [12, 'D5', 4, 0.65]],
  [[0, 'C#5', 4, 0.7], [4, 'E5', 4, 0.65], [8, 'G5', 6, 0.7]],
  [[0, 'F5', 6, 0.75], [8, 'E5', 2, 0.6], [10, 'D5', 2, 0.6], [12, 'A4', 4, 0.6]],
  [[0, 'D5', 8, 0.65], [8, 'A#4', 4, 0.55], [12, 'A4', 4, 0.55]],
];
const LOFI_BRIDGE_TUNE: Placed[][] = twice([
  [[0, 'F5', 8, 0.65], [8, 'D5', 8, 0.6]], [[0, 'E5', 16, 0.6]],
  [[0, 'D5', 6, 0.6], [8, 'F5', 4, 0.6], [12, 'A5', 4, 0.65]], [[0, 'G5', 8, 0.65], [8, 'E5', 8, 0.6]],
]);
const LOFI_BELLS: Placed[][] = twice([
  [[8, 'A5', 2, 0.5], [10, 'G5', 2, 0.45]], [[12, 'E5', 4, 0.5]],
  [[8, 'A5', 2, 0.5], [10, 'C6', 2, 0.5], [12, 'E6', 4, 0.55]], [[4, 'D6', 4, 0.45], [12, 'A5', 4, 0.4]],
]);
// The quiet in-between hats play only half the time: a dusty, uneven sixteenth.
const lofiHats = (open: boolean): Array<number | [number, number, number, number]> => Array.from({ length: 16 }, (_, step): [number, number, number, number] => [step, step % 4 === 0 ? 0.5 : step % 2 === 0 ? 0.4 : 0.2, 1, step % 2 ? 0.5 : 1]).filter(([step]) => !open || step !== 14);
const LOFI_BEAT: Hits = { kick: [0, [7, 0.7], 10], snare: [4, 12], closedHH: lofiHats(false) };
const LOFI_TURN: Hits = { kick: [0, [7, 0.7], 10], snare: [4, 12, [15, 0.35]], closedHH: lofiHats(true), openHH: [[14, 0.55]] };
const lofiDrums = twice([LOFI_BEAT, LOFI_BEAT, LOFI_BEAT, LOFI_TURN]);

const LATE_STUDY: SampleSong = {
  id: 'late-study', name: 'Late Study', genre: 'Lo-fi hip hop',
  hint: 'Lo-fi hip hop in D minor at 80 BPM, swung throughout, on five lanes: an FM electric piano made dusty by its own drive, tone and chorus and wavering on a detuned second layer, strummed jazz chords, a felt piano with the tune, bells whose echo send rises by automation and whose notes land anywhere in the stereo, a breathy pad, hats left to chance, and an outro that slows like a tape winding down',
  tempo: 80, drumSwing: 0.45, kit: 'lofi-dirty', drumVolume: 0.7, level: 0.7,
  lanes: [
    { preset: 'builtin-bass', name: 'Bass', octaveShift: -1, swing: true },
    { preset: 'builtin-grand-piano', name: 'Rhodes', swing: true, sound: {
      layer: { enabled: true, mix: 0.3, detune: 14, brightness: -0.5, attack: 0, width: 0.6 },
      inserts: { drive: 0.3, tone: -0.45, chorus: { mix: 0.35, depth: 0.5, rate: 0.4 } }, fxSends: { reverb: 0.3 } } },
    // A route from the random source to the pan puts each note somewhere else.
    { preset: 'builtin-keys-d50-bell', name: 'Bells', sound: { modMatrix: [{ source: 'random', destination: 'pan', depth: 0.5 }], fxSends: { reverb: 0.2, auxA: 0.2, delay: 0.25 } } },
    { preset: 'builtin-keys-felt', name: 'Felt Piano', swing: true, sound: { inserts: { tone: -0.25 }, fxSends: { reverb: 0.35, auxB: 0.2 } } },
    { preset: 'builtin-pad-d50-breath', name: 'Breath', sound: { gain: 0.6, fxSends: { reverb: 0.4 } } },
  ],
  effects: {
    reverb: { enabled: true, kind: 'room', decay: 1.6, mix: 0.3, preDelay: 0.02, damping: 0.6 },
    // The bells' tape echo: darker each time round, and wavering.
    delay: { enabled: true, time: 0.38, feedback: 0.5, mix: 0.3, color: 0.55, wow: 0.45 },
    aux: [{ kind: 'echo', level: 0.65, main: 0.56, shape: 0.55 }, { kind: 'hall', level: 0.8, main: 2.5, shape: 0.4 }],
    eq: { enabled: true, low: 2, mid: 0, high: -4 },
  },
  scenes: [
    // The electric piano comes in from behind a closed filter, over the pad.
    { id: 'lofi-intro', name: 'Intro', color: 'teal', bars: 8, lanes: { 2: lofiKeys(LOFI_CHORDS), 5: lofiPad(LOFI_CHORDS) },
      drums: [{}, {}, {}, {}, { closedHH: lofiHats(false) }, { closedHH: lofiHats(false) }, { closedHH: lofiHats(false) }, LOFI_TURN],
      // The dusty hats lift their tone with the piano's filter.
      drumAutomation: { closedHH: { tone: ramp(BARS_8, 0.15, 0.5) } },
      automation: { 2: { cutoff: ramp(BARS_8, 400, 4000) } } },
    // The snare is mostly dry; the last one of every four bars sinks into the room.
    { id: 'lofi-loop', name: 'Loop', color: 'blue', bars: 8, lanes: { 1: lofiBass(LOFI_ROOTS), 2: lofiKeys(LOFI_CHORDS), 5: lofiPad(LOFI_CHORDS) }, drums: lofiDrums,
      drumAutomation: { snare: { reverbSend: tail(8, 16, [4, 12], 4, 0.3) } } },
    { id: 'lofi-tune', name: 'Tune', color: 'pink', bars: 8, lanes: { 1: lofiBass(LOFI_ROOTS), 2: lofiKeys(LOFI_CHORDS), 4: LOFI_TUNE, 5: lofiPad(LOFI_CHORDS) }, drums: lofiDrums },
    // The bells answer, their echo coming up.
    { id: 'lofi-bells', name: 'Bells', color: 'violet', bars: 8, lanes: { 1: lofiBass(LOFI_ROOTS), 2: lofiKeys(LOFI_CHORDS), 3: LOFI_BELLS, 4: LOFI_TUNE.map(bar => bar.slice(0, 2)), 5: lofiPad(LOFI_CHORDS) }, drums: lofiDrums,
      automation: { 3: { auxASend: [...held(64, 0.15), ...ramp(64, 0.15, 0.7)] } } },
    // A kalimba has the bridge's tune.
    { id: 'lofi-bridge', name: 'Bridge', color: 'green', bars: 8, sounds: { 4: { preset: 'builtin-pluck-kalimba', sound: { inserts: { tone: -0.2 } } } }, lanes: { 1: lofiBass(LOFI_BRIDGE_ROOTS), 2: lofiKeys(LOFI_BRIDGE), 3: LOFI_BELLS.map((bar, index) => (index % 2 ? bar : [])), 4: LOFI_BRIDGE_TUNE, 5: lofiPad(LOFI_BRIDGE) }, drums: lofiDrums },
    // A little slower than the rest, as if the tape were running down.
    { id: 'lofi-outro', name: 'Outro', color: 'teal', bars: 8, tempo: 74,
      // The electric piano becomes an older suitcase one, as dusty.
      sounds: { 2: { preset: 'builtin-keys-suitcase', sound: { gain: 0.8, inserts: { drive: 0.3, tone: -0.45, chorus: { mix: 0.35, depth: 0.5, rate: 0.4 } } } } },
      lanes: { 2: lofiKeys(LOFI_CHORDS), 3: LOFI_BELLS, 4: LOFI_TUNE.map(bar => bar.slice(0, 1)), 5: lofiPad(LOFI_CHORDS) },
      drums: [LOFI_BEAT, LOFI_BEAT, { closedHH: lofiHats(false) }, { closedHH: lofiHats(false) }, {}, {}, {}, {}],
      // The tape slows: the kick and the snare sag in pitch and the hats go dull.
      drumAutomation: { kick: { tune: ramp(BARS_8, 0, -0.6) }, snare: { tune: ramp(BARS_8, 0, -0.6) }, closedHH: { tone: ramp(BARS_8, 0.4, 0.1) } },
      automation: { 2: { cutoff: ramp(BARS_8, 4000, 500) }, 5: { level: ramp(BARS_8, 0.6, 0.1) } } },
  ],
  // 48 bars at 80 and 8 at 74: two minutes and 50 seconds.
  order: [['lofi-intro', 1], ['lofi-loop', 1], ['lofi-tune', 1], ['lofi-bells', 1], ['lofi-bridge', 1], ['lofi-tune', 1], ['lofi-outro', 1]],
};

// ---------------------------------------------------------------- Fracture Line (drum and bass, 4/4 and 7/8)
// Drum and bass in F sharp minor at 174 BPM: a sub bass under a Reese (two detuned saws) whose filter
// opens by automation, a dark pad, chord stabs on the off-beats, a glass lead into a dotted-eighth
// echo, and an Amen-style break on the recorded kit, its ghost notes left to chance. Twice the
// drums go mad: the Meltdown drops into 7/8 and every drum plays repeats of three and four in a
// step, more of them and harder every bar, ending in a snare rolled on every step.

const DNB_CHORDS: Record<string, string[]> = { 'F#m': ['F#3', 'A3', 'C#4'], D: ['F#3', 'A3', 'D4'], A: ['E3', 'A3', 'C#4'], E: ['E3', 'G#3', 'B3'] };
const DNB_ROOTS: Record<string, string> = { 'F#m': 'F#1', D: 'D2', A: 'A1', E: 'E2' };
const DNB = twice(['F#m', 'D', 'A', 'E']);
const sub = DNB.map((name): Placed[] => [[0, DNB_ROOTS[name], 7, 1], [10, DNB_ROOTS[name], 6, 0.9]]);
const reeseHeld = DNB.map((name): Placed[] => [[0, up(DNB_ROOTS[name], 12), 16, 0.8]]);
const reese = DNB.map((name): Placed[] => {
  const note = up(DNB_ROOTS[name], 12);
  return [[0, note, 6, 0.9], [6, note, 2, 0.7], [10, note, 6, 0.85]];
});
const dnbPad = (velocity: number, steps = 16) => DNB.map((name): Placed[] => [[0, DNB_CHORDS[name].map(note => up(note, 12)), steps, velocity]]);
const dnbStabs = DNB.map((name): Placed[] => {
  const chord = DNB_CHORDS[name].map(note => up(note, 12));
  return [[3, chord, 1, 0.6], [6, chord, 2, 0.8], [14, chord, 1, 0.7]];
});
const GLASS: Placed[][] = twice([
  [[0, 'C#5', 4, 0.85], [4, 'A4', 2, 0.7], [6, 'B4', 2, 0.75], [8, 'C#5', 6, 0.85], [14, 'E5', 2, 0.8]],
  [[0, 'F#5', 8, 0.9], [8, 'E5', 4, 0.8], [12, 'D5', 4, 0.75]],
  [[0, 'E5', 4, 0.85], [4, 'C#5', 4, 0.8], [8, 'A4', 2, 0.7], [10, 'B4', 2, 0.75], [12, 'C#5', 4, 0.8]],
  [[0, 'B4', 12, 0.85], [12, 'G#4', 4, 0.7]],
]);

const DNB_HATS: Array<[number, number, number?, number?]> = Array.from({ length: 16 }, (_, step): [number, number, number, number] => [step, step % 4 === 2 ? 0.45 : step % 2 === 0 ? 0.3 : 0.2, 1, step % 2 ? 0.6 : 1]);
const AMEN: Hits = {
  kick: [[0, 1], [2, 0.8], [10, 1], [11, 0.7]],
  snare: [[4, 1], [7, 0.4, 1, 0.7], [9, 0.45, 1, 0.7], [12, 1], [15, 0.4, 1, 0.6]],
  closedHH: DNB_HATS,
};
const AMEN_B: Hits = { ...AMEN, kick: [[0, 1], [2, 0.8], [6, 0.6, 1, 0.6], [10, 1]], snare: [[4, 1], [7, 0.4], [12, 1], [13, 0.4, 1, 0.6], [15, 0.5]] };
const AMEN_FILL: Hits = { ...AMEN, snare: [[4, 1], [7, 0.4], [12, 0.9, 2], [13, 0.8, 2], [14, 0.9, 3], [15, 1, 4]], ride: [[8, 0.7], [9, 0.7]], snare2: [[10, 0.8], [11, 0.8]] };
const dnbBars: Hits[] = [{ ...AMEN, crash: [0] }, AMEN, AMEN, AMEN_B, AMEN, AMEN, AMEN_B, AMEN_FILL];
const BUILD_BEATS: Hits[] = [
  ...Array<Hits>(4).fill({ closedHH: DNB_HATS }),
  { closedHH: DNB_HATS, kick: [[0, 0.8]] }, AMEN, AMEN_B,
  { snare: Array.from({ length: 16 }, (_, step): [number, number, number] => [step, Number((0.4 + step * 0.035).toFixed(3)), step >= 12 ? 3 : step >= 8 ? 2 : 1]) },
];
// The Meltdown, seven sixteenths short of two beats a bar: every drum in repeats, more of them every bar.
const MELTDOWN: Hits[] = Array.from({ length: 8 }, (_, bar): Hits => {
  const heat = bar / 7, level = (value: number) => Number(Math.min(1, value).toFixed(3));
  if (bar === 7) return { kick: [[0, 1]], crash: [[0, 1]], snare: Array.from({ length: 14 }, (_, step): [number, number, number] => [step, level(0.6 + step * 0.03), 4]) };
  return {
    kick: [0, 3, 6, 8, 11].map((step, index): [number, number, number, number] => [step, index === 0 ? 1 : 0.8, 1, index === 0 ? 1 : level(0.5 + heat * 0.5)]),
    snare: Array.from({ length: 14 }, (_, step) => step).filter(step => step % 2 === 1 || bar >= 4)
      .map((step): [number, number, number, number] => [step, level(0.45 + heat * 0.45 + (step % 7 === 3 ? 0.1 : 0)), 1 + ((step * 3 + bar) % 4), step % 7 === 3 ? 1 : level(0.45 + heat * 0.5)]),
    snare2: [[2, 0.8, 2, 0.7], [9, 0.85, 3, 0.7], [12, 0.9, 2, level(0.6 + heat * 0.4)]],
    ride: [[5, 0.8, 3, 0.6], [10, 0.85, 2, 0.7], [13, 0.9, 4, level(0.5 + heat * 0.5)]],
    closedHH: Array.from({ length: 14 }, (_, step): [number, number, number, number] => [step, 0.35, step % 3 === 0 ? 3 : 1, 0.7]),
    openHH: [[6, 0.5, 1, 0.5]], ...(bar % 2 === 0 ? { crash: [[0, 0.8]] as Array<[number, number]> } : {}),
  };
});
const meltdownSub = DNB.map((name): Placed[] => [[0, DNB_ROOTS[name], 14, 0.9]]);
const meltdownReese = DNB.map((name): Placed[] => {
  const note = up(DNB_ROOTS[name], 12);
  return [[0, note, 3, 0.9], [6, note, 2, 0.8], [10, note, 4, 0.85]];
});

// The snare rings out into the reverb on the last hit of every fourth bar, as a break does.
const DNB_TAIL = tail(8, 16, [4, 7, 9, 12, 15], 4, 0.25);

// Axis Stack, a guest XY effects pad: each axis of its pad drives a stack of effects, and it keeps four
// sets of them. Its settings are its own (read from its page's source) and are written here in its
// own shape: the second set, Grit (a bit crusher and a downsampler across, a drive and a high-pass up),
// with Discobot's drums as its source. It takes the whole drum kit through the pad, so the drums leave
// Discobot's own mix (and its reverb send, hence `sends`) and come back through it; the four sets are
// the ones it comes with, since it needs all four.
//
// The pad is played by a gesture loop in beats ('beat' unit), which follows Discobot's tempo and
// the beat count it keeps. The beat counts on through every scene, and a 7/8 bar is three and a half
// beats, so a scene after a Meltdown starts a whole number of bars later than one before it: the
// loops here are one bar (4 beats) or two (8) long so they land on the bar wherever the scene begins
// (the Meltdown's is one beat long, so it needs no landing). A scene that holds no drums does not name
// the guest, which mutes it.
const AXIS_GUEST: SongGuest = { id: 'c0000000-0000-4000-8000-000000000003', url: featured('Axis Stack'), name: 'Axis Stack', sends: { reverb: 0.2 } };
const axisFx = (type: string, param: string, lo: number, hi: number, curve: string, fixed: Record<string, number> = {}, opts: Record<string, string> = {}) => ({ type, param, lo, hi, curve, on: true, fixed, opts });
interface AxisLoop { len: number; pts: Array<[time: number, x: number, y: number]> }
const axisSet = (name: string, restX: number, restY: number, x: ReturnType<typeof axisFx>[], y: ReturnType<typeof axisFx>[], loop?: AxisLoop) => ({
  name, route: 'xy', restX, restY, x, y, loopOn: Boolean(loop),
  loop: loop ? { unit: 'beat', len: loop.len, start: 0, pts: loop.pts.map(([time, px, py]) => [time, px, py, 1]) } : null,
});
const axisGrit = (restX: number, restY: number, loop?: AxisLoop) => ({
  v: 1, cur: 1, sample: 0, source: { mode: 'discobot', id: 'drums', name: 'Drums' }, gate: 'latch', loopSync: true, hold: false,
  sets: [
    axisSet('Bend', 0, 0.5, [axisFx('delay', 'mix', 0, 0.6, 'lin', { time: 0.375, feedback: 0.45 }), axisFx('reverb', 'mix', 0, 0.35, 'in', {}, { size: 'hall' })],
      [axisFx('pitch', 'semi', -12, 12, 'lin'), axisFx('filter', 'cutoff', 600, 16000, 'fold', { q: 5 }, { type: 'lowpass' })]),
    axisSet('Grit', restX, restY, [axisFx('crush', 'bits', 16, 3, 'out', { rate: 1 }), axisFx('crush', 'rate', 1, 24, 'in', { bits: 16 })],
      [axisFx('drive', 'amount', 0, 1, 'lin', { mix: 1 }), axisFx('filter', 'cutoff', 25, 1400, 'in', { q: 2 }, { type: 'highpass' })], loop),
    axisSet('Space', 0, 0, [axisFx('flanger', 'mix', 0, 0.8, 'in', { rate: 0.25, feedback: 0.7 }), axisFx('pan', 'pan', -0.8, 0.8, 's')],
      [axisFx('delay', 'mix', 0, 0.7, 'lin', { time: 0.5, feedback: 0.6 }), axisFx('reverb', 'mix', 0, 0.75, 'out', {}, { size: 'cave' })]),
    axisSet('Chop', 0, 0, [axisFx('chop', 'depth', 0, 1, 'out', { rate: 8 }, { shape: 'square' }), axisFx('filter', 'cutoff', 25, 900, 'in', { q: 3 }, { type: 'highpass' })],
      [axisFx('ring', 'mix', 0, 0.7, 'lin', { freq: 330 }), axisFx('flanger', 'mix', 0, 0.6, 'in', { rate: 2, feedback: 0.75 })]),
  ],
});
// A bar of grit that swells on the half bar and settles; the intro's.
const GRIT_FAINT = axisGrit(0.04, 0, { len: 4, pts: [[0, 0.06, 0.05], [2, 0.2, 0.12], [3.9, 0.06, 0.05]] });
// Two bars that rise: a crushed, driven and high-passed sweep that thins the break into the drop.
const GRIT_RISER = axisGrit(0, 0, { len: 8, pts: [[0, 0.1, 0.05], [3.9, 0.35, 0.3], [4, 0.3, 0.2], [7.9, 0.85, 0.9]] });
// A crunch on each snare (beats 1 and 3), clean between.
const GRIT_CRUNCH = axisGrit(0, 0, { len: 4, pts: [[0, 0.05, 0.05], [0.9, 0.05, 0.05], [1, 0.55, 0.2], [1.4, 0.1, 0.05], [2.9, 0.05, 0.05], [3, 0.7, 0.35], [3.5, 0.1, 0.05], [3.9, 0.05, 0.05]] });
const GRIT_HEAVY = axisGrit(0, 0, { len: 4, pts: [[0, 0.1, 0.15], [0.9, 0.1, 0.15], [1, 0.7, 0.45], [1.5, 0.15, 0.2], [2, 0.1, 0.15], [2.9, 0.1, 0.15], [3, 0.85, 0.55], [3.5, 0.2, 0.2], [3.9, 0.1, 0.15]] });
// Half a beat on, half a beat off, as the drums go mad.
const GRIT_FLUTTER = axisGrit(0, 0, { len: 1, pts: [[0, 0.25, 0.2], [0.45, 0.25, 0.2], [0.5, 0.8, 0.55], [0.95, 0.8, 0.55]] });
// No gesture, the pad resting a little off its corner.
const GRIT_REST = axisGrit(0.12, 0.08);

const FRACTURE_LINE: SampleSong = {
  id: 'fracture-line', name: 'Fracture Line', genre: 'Drum and bass',
  hint: 'Drum and bass in F sharp minor at 174 BPM: a sub bass under a Reese whose filter opens by automation, a dark pad, chord stabs, a glass lead into an echo, an Amen-style break with ghost notes left to chance, and two Meltdowns in 7/8 where every drum plays repeats of three and four in a step, more of them and harder every bar',
  tempo: 174, kit: 'recorded', drumVolume: 0.75, level: 0.6, guests: [AXIS_GUEST],
  lanes: [
    { preset: 'builtin-bass-sub', name: 'Sub', sound: { duck: 0.3, fxSends: { reverb: 0 } } },
    { preset: 'builtin-bass-reese', name: 'Reese', sound: { duck: 0.25, inserts: { drive: 0.3 }, fxSends: { reverb: 0.05 } } },
    { preset: 'builtin-pad-dark', name: 'Dark Pad', sound: { duck: 0.35, fxSends: { reverb: 0.45, auxB: 0.3 } } },
    { preset: 'builtin-pluck-stab', name: 'Stabs', sound: { pan: -0.2, fxSends: { reverb: 0.25, auxA: 0.25 } } },
    { preset: 'builtin-lead-glass', name: 'Glass Lead', sound: { pan: 0.15, fxSends: { reverb: 0.3, delay: 0.3 } } },
  ],
  drums: { kick: { reverbSend: 0 }, snare: { volume: 0.85 }, closedHH: { reverbSend: 0.3 }, snare2: { pan: -0.3 }, ride: { pan: 0.3 } },
  drumSends: { reverb: 0.2 },
  effects: {
    delay: { enabled: true, time: 0.259, feedback: 0.4, mix: 0.25, sync: '1/8d', color: 0.4 },
    reverb: { enabled: true, kind: 'hall', decay: 3, mix: 0.28, preDelay: 0.02, damping: 0.35 },
    aux: [{ kind: 'echo', level: 0.5, main: 0.259, shape: 0.45, sync: '1/8d' }, { kind: 'hall', level: 0.8, main: 4, shape: 0.3 }],
  },
  scenes: [
    // The pad and the lead behind closed filters, then the hats.
    { id: 'fracture-intro', name: 'Intro', color: 'blue', bars: 8, lanes: { 3: dnbPad(0.6), 5: GLASS },
      drums: [{}, {}, {}, {}, ...Array<Hits>(4).fill({ closedHH: DNB_HATS })],
      // The hats come up from nothing, and the drums go through Axis Stack's Grit with a faint crunch.
      drumAutomation: { closedHH: { volume: segment(BARS_8, 64, ramp(64, 0.12, 0.4)) } },
      guests: { [AXIS_GUEST.id]: { volume: 1, state: GRIT_FAINT } },
      automation: { 3: { cutoff: ramp(BARS_8, 400, 3000) }, 5: { cutoff: ramp(BARS_8, 600, 6000), auxBSend: held(BARS_8, 0.5) } } },
    // The Reese rising out of the dark, the break coming in, and a snare roll.
    // The last bar's snare roll gets louder and wetter, and the pad's grit rises twice over the scene.
    { id: 'fracture-build', name: 'Build', color: 'violet', bars: 8, lanes: { 2: reeseHeld, 3: dnbPad(0.55) }, drums: BUILD_BEATS,
      drumAutomation: { snare: { volume: segment(BARS_8, 112, ramp(16, 0.5, 0.95)), reverbSend: segment(BARS_8, 112, ramp(16, 0.2, 1)) } },
      guests: { [AXIS_GUEST.id]: { volume: 1, state: GRIT_RISER } },
      automation: { 2: { cutoff: ramp(BARS_8, 200, 2500) } } },
    // Dry snares, the last of every fourth bar wet; Grit crunches on each snare.
    { id: 'fracture-drop', name: 'Drop', color: 'red', bars: 8, lanes: { 1: sub, 2: reese, 3: dnbPad(0.4), 4: dnbStabs }, drums: dnbBars,
      drumAutomation: { snare: { reverbSend: DNB_TAIL } }, guests: { [AXIS_GUEST.id]: { volume: 1, state: GRIT_CRUNCH } },
      automation: { 2: { cutoff: held(BARS_8, 2500) } } },
    { id: 'fracture-lead', name: 'Lead', color: 'pink', bars: 8, lanes: { 1: sub, 2: reese, 3: dnbPad(0.4), 4: dnbStabs, 5: GLASS }, drums: dnbBars,
      drumAutomation: { snare: { reverbSend: DNB_TAIL } }, guests: { [AXIS_GUEST.id]: { volume: 1, state: GRIT_HEAVY } },
      automation: { 2: { cutoff: ramp(BARS_8, 1800, 4500) } } },
    // The drums go mad, in seven.
    // The Reese turns into a wobble bass, dirtier.
    { id: 'fracture-meltdown', name: 'Meltdown', color: 'red', signature: '7/8', bars: 8, sounds: { 2: { preset: 'builtin-bass-wobble', sound: { inserts: { drive: 0.35 } } } }, lanes: { 1: meltdownSub, 2: meltdownReese, 3: dnbPad(0.35, 14) }, drums: MELTDOWN,
      // The ride and the low tom cross the stereo field in opposite directions as the heat rises.
      drumAutomation: { ride: { pan: ramp(8 * 14, -0.8, 0.8) }, snare2: { pan: ramp(8 * 14, 0.8, -0.8) } },
      guests: { [AXIS_GUEST.id]: { volume: 1, state: GRIT_FLUTTER } },
      automation: { 2: { cutoff: ramp(8 * 14, 1500, 6000) } } },
    // No drums: the pad, the lead deep in the hall, the Reese low and closed. Axis Stack, which holds the drums, is not named here, so it is muted: nothing to crunch, and the break is clean.
    // The glass lead's tune on bell keys.
    { id: 'fracture-breakdown', name: 'Breakdown', color: 'teal', bars: 8, sounds: { 5: { preset: 'builtin-keys-d50-bell' } }, lanes: { 2: reeseHeld, 3: dnbPad(0.6), 5: GLASS }, drums: Array<Hits>(8).fill({}),
      automation: { 2: { cutoff: held(BARS_8, 400) }, 5: { auxBSend: held(BARS_8, 0.8) } } },
    { id: 'fracture-outro', name: 'Outro', color: 'blue', bars: 8, lanes: { 1: [...sub.slice(0, 2), [], [], [], [], [], []], 3: dnbPad(0.5), 5: GLASS.map(bar => bar.slice(0, 1)) },
      drums: [AMEN, AMEN_B, { closedHH: DNB_HATS }, { closedHH: DNB_HATS }, { closedHH: DNB_HATS.slice(0, 8) }, {}, {}, {}],
      // The hats fade out; the pad rests at a hint of Grit.
      drumAutomation: { closedHH: { volume: ramp(BARS_8, 0.4, 0.08) } }, guests: { [AXIS_GUEST.id]: { volume: 1, state: GRIT_REST } },
      automation: { 3: { cutoff: ramp(BARS_8, 3000, 300) } } },
  ],
  // 88 bars of 4/4 and 16 of 7/8 at 174 BPM: two minutes and 21 seconds.
  order: [
    ['fracture-intro', 1], ['fracture-build', 1], ['fracture-drop', 2], ['fracture-lead', 1], ['fracture-meltdown', 1], ['fracture-breakdown', 1],
    ['fracture-build', 1], ['fracture-lead', 2], ['fracture-meltdown', 1], ['fracture-drop', 1], ['fracture-outro', 1],
  ],
};

// ---------------------------------------------------------------- Market Day (Afrobeat, 12/8)
// D dorian in 12/8: four dotted-quarter beats to the bar (steps 0, 6, 12 and 18 of 24). The
// cymbal lane is a bell playing the standard twelve-eight pattern; congas, bongos and a shaker take
// the places of the toms and the clap. A highlife guitar chopping the off-beats, a marimba ostinato,
// a bass, a horn section riffing in octaves and an organ holding the chords.

const BELL = [0, 4, 8, 10, 14, 18, 22];
const MARKET_GROOVE: Hits = {
  crash: BELL.map((step): [number, number] => [step, step === 0 ? 0.8 : 0.6]),
  // The shaker's weak strokes are each left to chance, so it breathes.
  clap: Array.from({ length: 12 }, (_, eighth): [number, number, number, number] => [eighth * 2, eighth % 3 === 0 ? 0.45 : 0.25, 1, eighth % 3 === 0 ? 1 : 0.8]),
  snare2: [[4, 0.6], [10, 0.9], [16, 0.6], [22, 0.9]],
  ride: [[2, 0.5], [8, 0.6], [14, 0.5], [20, 0.6]],
  kick: [0, [12, 0.8], [18, 0.5]],
};
const MARKET_BREAK: Hits = { crash: MARKET_GROOVE.crash, clap: MARKET_GROOVE.clap };
const MARKET_FILL: Hits = { ...MARKET_GROOVE, snare2: [[4, 0.6], [10, 0.9], [14, 0.6], [16, 0.7], [18, 0.8], [20, 0.9], [22, 1]] };
const marketBars: Hits[] = [MARKET_GROOVE, MARKET_GROOVE, MARKET_GROOVE, MARKET_FILL];
const DM_RUN = ['D4', 'F4', 'A4', 'C5', 'A4', 'F4', 'D4', 'E4', 'F4', 'A4', 'G4', 'E4'];
const G_RUN = ['B3', 'D4', 'G4', 'B4', 'G4', 'D4', 'B3', 'C4', 'D4', 'G4', 'F4', 'D4'];
const ostinato = (run: string[]): Placed[] => run.map((note, eighth): Placed => [eighth * 2, note, 2, eighth % 3 === 0 ? 0.85 : 0.6]);
// Two bars, looping under four-bar scenes: the lane is shorter than the scene.
const marimba = [ostinato(DM_RUN), ostinato(G_RUN)];
const MARKET_ROOTS = ['D2', 'G2', 'D2', 'G2'];
const marketBass = MARKET_ROOTS.map((root): Placed[] => [[0, root, 4, 0.9], [6, up(root, 7), 2, 0.7], [10, up(root, 12), 2, 0.65], [12, root, 4, 0.85], [18, up(root, 10), 2, 0.7], [22, up(root, 7), 2, 0.6]]);
const MARKET_CHOP = [['D4', 'F4', 'A4'], ['D4', 'G4', 'B4'], ['D4', 'F4', 'A4'], ['D4', 'G4', 'B4']];
const guitar = MARKET_CHOP.map((chord): Placed[] => [2, 8, 10, 14, 20, 22].map((step): Placed => [step, chord, 1, step % 6 === 2 ? 0.7 : 0.55]));
const marketOrgan = chordBars([['C4', 'F4', 'A4'], ['B3', 'D4', 'F4', 'G4'], ['C4', 'F4', 'A4'], ['B3', 'D4', 'F4', 'G4']], 24, 0.45);
// The horns in octaves.
const octaves = (bars: Placed[][]) => bars.map(bar => bar.map(([step, note, ...rest]): Placed => [step, [note as string, up(note as string, -12)], ...rest]));
const HORNS = octaves(twice([
  [[0, 'A4', 2, 0.9], [4, 'C5', 2, 0.85], [6, 'D5', 4, 0.95], [12, 'F5', 2, 0.85], [14, 'E5', 2, 0.8], [16, 'D5', 2, 0.85], [18, 'C5', 4, 0.9]],
  [[0, 'B4', 4, 0.9], [6, 'D5', 2, 0.8], [8, 'B4', 2, 0.75], [12, 'G4', 6, 0.9], [20, 'A4', 2, 0.7], [22, 'B4', 2, 0.75]],
]));
const HORN_SHOUT = octaves(twice([
  [[0, 'D5', 2, 0.9], [2, 'F5', 2, 0.85], [4, 'A5', 4, 1], [12, 'G5', 2, 0.85], [14, 'F5', 2, 0.8], [16, 'D5', 6, 0.9]],
  [[0, 'B4', 2, 0.9], [2, 'D5', 2, 0.85], [4, 'G5', 4, 1], [12, 'F5', 2, 0.85], [14, 'D5', 2, 0.8], [16, 'B4', 6, 0.9]],
]));
const STEPS_12 = 4 * 24;

const MARKET_DAY: SampleSong = {
  id: 'market-day', name: 'Market Day', genre: 'Afrobeat in 12/8',
  hint: 'An Afrobeat groove in 12/8 at 96 BPM on the recorded kit and five lanes: a bell pattern, congas, bongos and a shaker that breathes by chance, a highlife guitar chopping the off-beats, a two-bar marimba ostinato looping under four-bar scenes, an SH-101 bass, a horn section in octaves and an organ',
  tempo: 96, kit: 'recorded', drumVolume: 0.85, level: 0.8,
  lanes: [
    { preset: 'builtin-bass-101', name: 'Bass', octaveShift: -1 },
    { preset: 'builtin-pluck-nylon', name: 'Highlife Guitar', sound: { pan: -0.3, inserts: { tone: 0.2 }, fxSends: { reverb: 0.15, auxA: 0.2 } } },
    { preset: 'builtin-pluck-m1-marimba', name: 'Marimba', sound: { pan: 0.2, fxSends: { reverb: 0.2 } } },
    { preset: 'builtin-keys-brass', name: 'Horns', sound: { fxSends: { reverb: 0.3 } } },
    { preset: 'builtin-keys-m1-organ', name: 'Organ', sound: { gain: 0.6, fxSends: { reverb: 0.3 } } },
  ],
  drums: {
    crash: { cymbalType: 'bell', volume: 0.5 }, clap: { percType: 'shaker', volume: 0.55, pan: -0.4 },
    snare2: { percType: 'conga', volume: 0.75, pan: 0.25 }, ride: { percType: 'bongo', volume: 0.6, pan: -0.25 },
  },
  drumSends: { reverb: 0.2 },
  effects: {
    reverb: { enabled: true, kind: 'room', decay: 1.2, mix: 0.25, preDelay: 0.01, damping: 0.3 },
    aux: [{ kind: 'echo', level: 0.6, main: 0.469, shape: 0.4, sync: '1/8' }, { kind: 'hall', level: 0.8, main: 2.5, shape: 0.4 }],
  },
  scenes: [
    // The shaker swells in from nothing.
    { id: 'market-start', name: 'Percussion', color: 'teal', signature: '12/8', bars: 4, lanes: {},
      drumAutomation: { clap: { volume: ramp(4 * 24, 0.12, 0.55) } },
      drums: [MARKET_BREAK, { ...MARKET_BREAK, snare2: MARKET_GROOVE.snare2 }, { ...MARKET_GROOVE, kick: [] }, MARKET_FILL] },
    { id: 'market-groove', name: 'Groove', color: 'green', signature: '12/8', bars: 4, lanes: { 1: marketBass, 2: guitar, 3: marimba }, laneBars: { 3: 2 }, drums: marketBars,
      // The shaker travels across the stereo field.
      drumAutomation: { clap: { pan: ramp(4 * 24, -0.7, 0.7) } } },
    { id: 'market-horns', name: 'Horns', color: 'pink', signature: '12/8', bars: 4, lanes: { 1: marketBass, 2: guitar, 3: marimba, 4: HORNS, 5: marketOrgan }, laneBars: { 3: 2 }, drums: marketBars },
    // The drums and the bass drop out; the organ, the guitar and the bell are left, and the horns call.
    // A kalimba in place of the guitar.
    { id: 'market-break', name: 'Break', color: 'blue', signature: '12/8', bars: 4, sounds: { 2: { preset: 'builtin-pluck-kalimba' } }, lanes: { 2: guitar, 4: [[], [], [], HORNS[1]], 5: marketOrgan },
      drums: [MARKET_BREAK, MARKET_BREAK, MARKET_BREAK, { ...MARKET_BREAK, snare2: MARKET_FILL.snare2 }],
      // The bell rings further into the room as the break goes on.
      drumAutomation: { crash: { reverbSend: ramp(4 * 24, 0.3, 1) } },
      automation: { 2: { cutoff: ramp(STEPS_12, 800, 5000) } } },
    // Bigger brass for the shout.
    { id: 'market-shout', name: 'Shout', color: 'red', signature: '12/8', bars: 4, sounds: { 4: { preset: 'builtin-keys-jupiter' } }, lanes: { 1: marketBass, 2: guitar, 3: marimba, 4: HORN_SHOUT, 5: marketOrgan }, laneBars: { 3: 2 },
      drums: [{ ...MARKET_GROOVE, kick: [0, [6, 0.6], [12, 0.8], [18, 0.6]] }, MARKET_GROOVE, MARKET_GROOVE, MARKET_FILL] },
  ],
  // 40 bars of twelve eighths at 96 BPM: two and a half minutes.
  order: [['market-start', 1], ['market-groove', 2], ['market-horns', 2], ['market-break', 1], ['market-horns', 1], ['market-shout', 2], ['market-groove', 1]],
};

// ---------------------------------------------------------------- Cathedral (ambient, 5/4)
// A minor in five: a pipe organ, a CS-80 that swells under it, a harp running up and down the chord in
// eighths, a choir of voices, a lead sent ever further into the long Hall by automation, and a kick
// like a slow heart. It slows twice, each time by the scene's own tempo.

const ORGAN_CHORDS = [['A3', 'B3', 'C4', 'E4'], ['F3', 'A3', 'C4', 'E4'], ['D3', 'F3', 'A3', 'E4'], ['E3', 'A3', 'B3']];
const organ = chordBars(ORGAN_CHORDS, 20, 0.6);
const swell = ['A2', 'F2', 'D2', 'E2'].map((root): Placed[] => [[0, [root, up(root, 7), up(root, 12)], 20, 0.5]]);
// Ten eighths up the chord over two octaves and back.
const HARP_RUN = [0, 1, 2, 3, 4, 5, 4, 3, 2, 1];
const harp = (chords: string[][], velocity: number) => chords.map((chord): Placed[] => {
  const tones = [...chord.slice(0, 3), ...chord.slice(0, 3).map(note => up(note, 12))].map(note => up(note, 12));
  return HARP_RUN.map((index, eighth): Placed => [eighth * 2, tones[index], 2, eighth % 5 === 0 ? velocity : velocity * 0.8]);
});
const choir = chordBars(ORGAN_CHORDS.map(chord => chord.map(note => up(note, 12))), 20, 0.45);
const CHANT: Placed[][] = [
  [[0, 'E5', 8], [8, 'C5', 4], [12, 'B4', 8]],
  [[0, 'A4', 12], [12, 'C5', 4], [16, 'E5', 4]],
  [[0, 'F5', 8], [8, 'E5', 4], [12, 'D5', 8]],
  [[0, 'B4', 16], [16, 'E5', 4]],
];
const HEART: Hits = { kick: [[0, 0.7], [3, 0.4]] };
const STEPS_5 = 4 * 20;
const auxSwell: Automation = { auxBSend: ramp(STEPS_5, 0.1, 0.9) };
// Choir, a guest by Aaron Van Dorn that sings a slowly changing melody in vowels. Its settings are its
// own controls by their ids (only those named are changed): A minor, a chorale's phrases at half
// time in its cathedral reverb, and its own arrangement off so the scenes lead it.
const CHOIR_GUEST: SongGuest = { id: 'c0000000-0000-4000-8000-000000000001', url: featured('Choir'), name: 'Choir', sends: { reverb: 0.3, auxB: 0.2 } };
const choirSings = (controls: Record<string, string | number | boolean>) => ({ controls: {
  keySelect: '9', modeSelect: 'minor', phraseStyle: 'chorale', contourShape: 'arch', halfTime: true, restOption: true, arrOn: false, reverbType: 'cathedral', ...controls,
} });

const CATHEDRAL: SampleSong = {
  id: 'cathedral', name: 'Cathedral', genre: 'Ambient in 5/4',
  hint: 'Ambient music in 5/4 at 72 BPM, slowing to 60 and then 56 by its scenes\' own tempos: a pipe organ, a CS-80 swell with a second layer an octave up fading in under it, a harp running up and down the chords, a choir of recorded voices, a lead that glides and wavers and is sent ever deeper into the long Hall by automation, a heartbeat kick, the organ turning into a drifting pad at the end, and Choir, a guest instrument, singing the last three scenes with other settings in each',
  tempo: 72, kit: 'clean-analog', level: 0.5, guests: [CHOIR_GUEST],
  lanes: [
    { preset: 'builtin-pad-cs80-swell', name: 'Swell', octaveShift: -1, sound: { gain: 0.8, layer: { enabled: true, mix: 0.3, detune: 1200, brightness: -0.5, attack: 1.5, width: 1 }, fxSends: { reverb: 0.5, phaser: 0.4 } } },
    { preset: 'builtin-keys-pipe-organ', name: 'Organ', sound: { fxSends: { reverb: 0.45 } } },
    { preset: 'builtin-lead-ms-hollow', name: 'Chant Lead', octaveShift: 1, sound: { ...glide(0.12), ...vibrato(0.3, 4.5), fxSends: { reverb: 0.3, auxA: 0.25, auxB: 0.1 } } },
    { preset: 'builtin-pluck-harp', name: 'Harp', sound: { pan: 0.3, fxSends: { reverb: 0.4, auxB: 0.3 } } },
    { preset: 'builtin-pad-m1-voices', name: 'Choir', sound: { gain: 0.7, pan: -0.2, fxSends: { reverb: 0.5 } } },
  ],
  drums: { kick: { volume: 0.7, tone: 0.3 } },
  effects: {
    reverb: { enabled: true, kind: 'hall', decay: 4, mix: 0.35, preDelay: 0.03, damping: 0.3 },
    // A deep, slow phaser on the swell.
    phaser: { enabled: true, rate: 0.15, depth: 0.85, feedback: 0.6, mix: 0.6 },
    aux: [{ kind: 'echo', level: 0.55, main: 0.833, shape: 0.5, sync: '1/4' }, { kind: 'hall', level: 0.85, main: 5, shape: 0.25 }],
  },
  scenes: [
    { id: 'cathedral-nave', name: 'Nave', color: 'blue', signature: '5/4', bars: 4, lanes: { 2: organ }, drums: [{}, {}, HEART, HEART],
      // The heart grows stronger.
      drumAutomation: { kick: { volume: ramp(STEPS_5, 0.25, 0.7) } } },
    { id: 'cathedral-harp', name: 'Harp', color: 'green', signature: '5/4', bars: 4, lanes: { 2: organ, 4: harp(ORGAN_CHORDS, 0.6) }, drums: [HEART, HEART, HEART, HEART],
      // Each beat rings longer.
      drumAutomation: { kick: { extra: ramp(STEPS_5, 0.3, 0.9) } } },
    // Choir sings with the recorded voices: four voices, slow to start and slow to let go.
    { id: 'cathedral-choir', name: 'Choir', color: 'violet', signature: '5/4', bars: 4,
      guests: { [CHOIR_GUEST.id]: { volume: 0.55, state: choirSings({ voices: 4, harmonic: 20, pitchRange: 1, pitchEvolution: 25, attack: 120, release: 300, filterCutoff: 1800, reverbMix: 45, vowelRate: 0.25 }) } },
      lanes: { 1: swell, 2: organ, 3: CHANT, 4: harp(ORGAN_CHORDS, 0.45), 5: choir }, drums: [HEART, HEART, HEART, HEART],
      // The heart slows and sinks in pitch with the choir.
      drumAutomation: { kick: { tune: ramp(STEPS_5, 0, -0.4), extra: held(STEPS_5, 0.9) } },
      automation: { 3: auxSwell } },
    // Without the heartbeat, slower, the last chord turned to E major.
    // The chant on a soft lead; Choir opens up, six voices higher and brighter.
    { id: 'cathedral-light', name: 'Light', color: 'teal', signature: '5/4', bars: 4, tempo: 60,
      sounds: { 3: { preset: 'builtin-lead-soft', sound: { ...glide(0.12), ...vibrato(0.25, 4.5) } } },
      guests: { [CHOIR_GUEST.id]: { volume: 0.65, state: choirSings({ voices: 6, harmonic: 45, pitchRange: 2, pitchEvolution: 40, attack: 150, release: 400, filterCutoff: 3200, reverbMix: 55, vowelOpen: 85 }) } },
      lanes: { 1: swell, 3: CHANT.map(bar => bar.slice(0, 1)), 4: harp([...ORGAN_CHORDS.slice(0, 3), ['E3', 'G#3', 'B3']], 0.5), 5: chordBars([...ORGAN_CHORDS.slice(0, 3), ['E3', 'G#3', 'B3']].map(chord => chord.map(note => up(note, 12))), 20, 0.45) },
      drums: [{}, {}, {}, {}], automation: { 3: { auxBSend: held(STEPS_5, 0.9) } } },
    // Slower again: the organ and the choir on A minor, the harp thinning out.
    // The organ dissolves into a drifting pad; Choir down to two voices, still and dark.
    { id: 'cathedral-coda', name: 'Coda', color: 'blue', signature: '5/4', bars: 4, tempo: 56,
      sounds: { 2: { preset: 'builtin-pad-wavestation' } },
      guests: { [CHOIR_GUEST.id]: { volume: 0.4, state: choirSings({ voices: 2, harmonic: 0, pitchRange: 0, pitchEvolution: 0, rhythmEvolution: 0, attack: 200, release: 500, filterCutoff: 900, reverbMix: 60 }) } },
      lanes: { 2: [...organ.slice(0, 3), [[0, ['A3', 'C4', 'E4'], 20, 0.55]]], 4: harp(ORGAN_CHORDS, 0.4).map((bar, index) => bar.filter((_, eighth) => eighth % (index + 1) === 0)), 5: [...choir.slice(0, 3), [[0, ['A4', 'C5', 'E5'], 20, 0.4]]] },
      drums: [{}, {}, {}, {}], automation: { 5: { level: ramp(STEPS_5, 0.7, 0.05) } } },
  ],
  // 20 bars at 72, 4 at 60 and 4 at 56: two minutes and twenty seconds.
  order: [['cathedral-nave', 1], ['cathedral-harp', 1], ['cathedral-choir', 2], ['cathedral-light', 1], ['cathedral-harp', 1], ['cathedral-choir', 1], ['cathedral-coda', 1]],
};

// ---------------------------------------------------------------- Lanterns Over Dark Water (post-rock, 4/4)
// Seven minutes in B minor at 100 BPM, after the manner of Mogwai: the same four chords (B minor,
// G major seven, E minor, F sharp, two bars each) all the way through, and everything else about it
// moving. A clean guitar picks an arpeggio into a dotted-eighth echo; a glockenspiel rings into a
// long hall; strings swell; and a wall of distorted, tremolo-picked guitar (a step repeated four
// times, a sixteenth each) climbs out of nothing. The dynamics are made with the effects as much as
// the notes: the guitar's filter opens through the first section and closes in the last, the wall's
// level, brightness and drive are swept up through each Rise and down through the Fall, and the
// reverb and the hall take more of each lane the quieter the music gets.

const LANTERN_CHORDS = [
  ['B3', 'F#4', 'B4', 'D5'], ['B3', 'F#4', 'B4', 'D5'], ['G3', 'D4', 'F#4', 'B4'], ['G3', 'D4', 'F#4', 'B4'],
  ['E3', 'B3', 'E4', 'G4'], ['E3', 'B3', 'E4', 'G4'], ['F#3', 'C#4', 'F#4', 'B4'], ['F#3', 'C#4', 'F#4', 'A#4'],
];
const LANTERN_ROOTS = ['B1', 'B1', 'G1', 'G1', 'E2', 'E2', 'F#1', 'F#1'];
// The guitar's figure: eight eighths through the chord, the first of each beat a little harder.
const PICK = [0, 1, 3, 2, 1, 2, 3, 1];
const picking = (gentle: number) => LANTERN_CHORDS.map((chord): Placed[] => PICK.map((note, eighth): Placed => [eighth * 2, chord[note], 2, (eighth % 2 ? 0.55 : 0.75) * gentle]));
const bassHeld = LANTERN_ROOTS.map((root, bar): Placed[] => (bar % 2 ? [] : [[0, root, 32, 0.8]]));
const bassDriving = LANTERN_ROOTS.map((root): Placed[] => Array.from({ length: 8 }, (_, eighth): Placed => [eighth * 2, root, 2, eighth % 4 === 0 ? 1 : 0.85]));
const GLOCK: Placed[][] = [
  [[0, 'D6', 4, 0.7], [4, 'C#6', 4, 0.6], [8, 'B5', 8, 0.75]],
  [[0, 'F#5', 8, 0.6], [8, 'A5', 8, 0.65]],
  [[0, 'B5', 4, 0.7], [4, 'A5', 4, 0.6], [8, 'F#5', 8, 0.7]],
  [[0, 'D6', 8, 0.65], [8, 'B5', 8, 0.6]],
  [[0, 'G5', 4, 0.7], [4, 'B5', 4, 0.6], [8, 'E6', 8, 0.75]],
  [[0, 'D6', 8, 0.65], [8, 'B5', 8, 0.6]],
  [[0, 'C#6', 4, 0.7], [4, 'B5', 4, 0.6], [8, 'F#5', 8, 0.7]],
  [[0, 'A#5', 8, 0.65], [8, 'C#6', 8, 0.6]],
];
const GLOCK_SPARSE = GLOCK.map((bar, index): Placed[] => (index % 2 ? [] : bar.slice(-1)));
const STRING_CHORDS = [['B3', 'D4', 'F#4'], ['B3', 'D4', 'G4'], ['B3', 'E4', 'G4'], ['A#3', 'C#4', 'F#4']];
const strings = STRING_CHORDS.flatMap((chord): Placed[][] => [[[0, chord, 32, 0.7]], []]);
// The wall: a power chord on every beat, each beat picked four times.
const POWER = [['B2', 'F#3', 'B3'], ['G2', 'D3', 'G3'], ['E2', 'B2', 'E3'], ['F#2', 'C#3', 'F#3']];
const tremolo = POWER.flatMap((chord): Placed[][] => {
  const bar: Placed[] = [0, 4, 8, 12].map((step): Placed => [step, chord, 4, step === 0 ? 1 : 0.85, { ratchet: 4 }]);
  return [bar, bar];
});

const SOFT_HATS: Hits = { closedHH: [0, 2, 4, 6, 8, 10, 12, 14].map((step): [number, number] => [step, step % 4 === 0 ? 0.25 : 0.15]) };
const GLOW_BEAT: Hits = { ...SOFT_HATS, kick: [[0, 0.4]] };
const GATHER_BEAT: Hits = {
  closedHH: [0, 2, 4, 6, 8, 10, 12, 14].map((step): [number, number] => [step, step % 4 === 0 ? 0.35 : 0.22]),
  kick: [[0, 0.65], [8, 0.5]], snare2: [[6, 0.4], [14, 0.45]], ride: [[10, 0.35], [11, 0.3, 1, 0.6]],
};
// The Rise: the snare comes in and gets harder, then rolls in eighths and sixteenths into the Storm.
const RISE_BEATS: Hits[] = [
  ...[0.45, 0.5, 0.55, 0.6, 0.68, 0.75].map((level): Hits => ({ ...GATHER_BEAT, snare: [[4, level], [12, level]], kick: [[0, 0.8], [8, 0.7]] })),
  { kick: [[0, 0.85], [8, 0.8]], snare: [0, 2, 4, 6, 8, 10, 12, 14].map((step): [number, number] => [step, 0.55 + step * 0.02]), closedHH: GATHER_BEAT.closedHH },
  { kick: [[0, 0.9], [8, 0.9]], snare: Array.from({ length: 16 }, (_, step): [number, number] => [step, 0.6 + step * 0.025]), crash: [[15, 0.6]] },
];
const STORM_BEAT: Hits = {
  kick: [[0, 1], [3, 0.8], [8, 1], [10, 0.85]], snare: [[4, 1], [12, 1]],
  crash: [[0, 0.9], [8, 0.6]], openHH: [2, 6, 10, 14].map((step): [number, number] => [step, 0.55]),
};
const STORM_FILL: Hits = { ...STORM_BEAT, snare: [[4, 1], [12, 1]], snare2: [[13, 0.9], [14, 0.9]], ride: [[11, 0.85], [12, 0.85]], crash: [[0, 0.9]] };
const stormBeats: Hits[] = [STORM_BEAT, STORM_BEAT, STORM_BEAT, STORM_BEAT, STORM_BEAT, STORM_BEAT, STORM_BEAT, STORM_FILL];
// The Fall: the same beat, quieter each bar, and fewer hits.
const FALL_BEATS: Hits[] = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3].map((level, bar): Hits => ({
  kick: [[0, level], ...(bar < 4 ? [[8, level * 0.9] as [number, number]] : [])], snare: bar < 6 ? [[12, level]] : [], ...(bar === 0 ? { crash: [[0, 0.9]] as Array<[number, number]> } : {}),
}));
const EMBER_BEATS: Hits[] = Array.from({ length: 8 }, (_, bar): Hits => (bar % 2 ? {} : { kick: [[0, 0.35]] }));
const nothing: Hits[] = Array.from({ length: 8 }, () => ({}));

const LANTERNS: SampleSong = {
  id: 'lanterns', name: 'Lanterns Over Dark Water', genre: 'Post-rock, 7 minutes',
  hint: 'Seven minutes of post-rock in B minor at 100 BPM, on all five lanes: a clean guitar into a dotted-eighth echo, a glockenspiel into a long hall, strings, and a wall of tremolo-picked guitar, built quiet to loud and back by automation of the filters, levels, drive and reverb sends',
  tempo: 100, kit: 'recorded', drumVolume: 0.5, level: 0.47,
  lanes: [
    { preset: 'builtin-bass-pro', name: 'Bass', octaveShift: -1, sound: { gain: 1.35, inserts: { drive: 0.15 }, fxSends: { reverb: 0.1 } } },
    { preset: 'builtin-keys-juno', name: 'Clean Guitar',
      sound: { gain: 2, inserts: { chorus: { mix: 0.3, depth: 0.4, rate: 0.5 } }, fxSends: { reverb: 0.3, auxA: 0.45, auxB: 0.15 } } },
    { preset: 'builtin-pluck-bell', name: 'Glockenspiel', octaveShift: 1, sound: { gain: 1.4, fxSends: { reverb: 0.25, auxA: 0.2, auxB: 0.5 } } },
    { preset: 'builtin-lead-jp', name: 'Tremolo Wall',
      sound: { gain: 0.7, inserts: { drive: 0.65, tone: -0.15 }, fxSends: { reverb: 0.35, auxB: 0.3 } } },
    { preset: 'builtin-pad-cs80', name: 'Strings', sound: { gain: 0.65, fxSends: { reverb: 0.4, auxB: 0.3 } } },
  ],
  drums: { kick: { volume: 0.9 }, crash: { volume: 0.6 } },
  drumSends: { reverb: 0.25 },
  effects: {
    reverb: { enabled: true, kind: 'hall', decay: 4, mix: 0.35, preDelay: 0.03, damping: 0.3 },
    aux: [{ kind: 'echo', level: 0.6, main: 0.45, shape: 0.45, sync: '1/8d' }, { kind: 'hall', level: 0.85, main: 6, shape: 0.3 }],
    eq: { enabled: true, low: 1, mid: 0, high: 0 },
  },
  scenes: [
    // The guitar alone, its filter opening across the eight bars and its echo deepening.
    { id: 'lanterns-drift', name: 'Drift', color: 'blue', bars: 8, lanes: { 2: picking(0.8) }, drums: nothing,
      automation: { 2: { cutoff: ramp(BARS_8, 500, 5000), auxBSend: ramp(BARS_8, 0.1, 0.4) } } },
    { id: 'lanterns-glow', name: 'Glow', color: 'teal', bars: 8, lanes: { 1: bassHeld, 2: picking(0.85), 3: GLOCK }, drums: Array(8).fill(GLOW_BEAT) },
    { id: 'lanterns-gather', name: 'Gather', color: 'green', bars: 8, lanes: { 1: bassHeld, 2: picking(0.9), 3: GLOCK, 5: strings }, drums: Array(8).fill(GATHER_BEAT),
      automation: { 5: { level: ramp(BARS_8, 0.2, 0.65) } } },
    // Everything drops away but the guitar and the glockenspiel, deep in the hall.
    // A harp picks the figure.
    { id: 'lanterns-hush', name: 'Hush', color: 'violet', bars: 8, sounds: { 2: { preset: 'builtin-pluck-harp' } }, lanes: { 2: picking(0.6), 3: GLOCK_SPARSE }, drums: nothing,
      automation: { 2: { reverbSend: held(BARS_8, 0.7), auxBSend: held(BARS_8, 0.6) }, 3: { auxBSend: held(BARS_8, 0.85) } } },
    // The wall climbs out of nothing: louder, brighter and dirtier with every step.
    { id: 'lanterns-rise', name: 'Rise', color: 'pink', bars: 8, lanes: { 1: bassHeld, 2: picking(0.9), 4: tremolo, 5: strings }, drums: RISE_BEATS,
      // The snare is dry at first and washes out into the Storm.
      drumAutomation: { snare: { reverbSend: ramp(BARS_8, 0.2, 1) } },
      automation: { 4: { level: ramp(BARS_8, 0.03, 0.7), cutoff: ramp(BARS_8, 700, 9000), drive: ramp(BARS_8, 0, 0.6) }, 5: { level: ramp(BARS_8, 0.5, 0.85) } } },
    // Brighter strings for the storm.
    { id: 'lanterns-storm', name: 'Storm', color: 'red', bars: 8, sounds: { 5: { preset: 'builtin-pad-jp' } }, lanes: { 1: bassDriving, 2: picking(1), 3: GLOCK, 4: tremolo, 5: strings }, drums: stormBeats,
      // In the last bar's fill the ride and the low tom cross the stereo field.
      drumAutomation: { ride: { pan: segment(BARS_8, 123, [-0.7, 0.7]) }, snare2: { pan: segment(BARS_8, 125, [0.7, -0.7]) } },
      automation: { 1: { drive: held(BARS_8, 0.5) } } },
    { id: 'lanterns-break', name: 'Break', color: 'violet', bars: 8, lanes: { 3: GLOCK, 5: strings }, drums: nothing,
      automation: { 3: { auxBSend: held(BARS_8, 0.9) }, 5: { reverbSend: held(BARS_8, 0.8), level: ramp(BARS_8, 0.65, 0.4) } } },
    // The wall dies away, and the guitar's echo takes over.
    { id: 'lanterns-fall', name: 'Fall', color: 'pink', bars: 8, lanes: { 1: bassHeld, 2: picking(0.9), 3: GLOCK, 4: tremolo, 5: strings }, drums: FALL_BEATS,
      // The kick and snare sink into the reverb as the wall dies.
      drumAutomation: { snare: { reverbSend: ramp(BARS_8, 0.4, 1) }, kick: { reverbSend: ramp(BARS_8, 0.3, 0.9) } },
      automation: { 4: { level: ramp(BARS_8, 0.7, 0), cutoff: ramp(BARS_8, 9000, 500) }, 2: { auxASend: ramp(BARS_8, 0.45, 0.8) } } },
    // The guitar's filter closes and the room fills with its reverb.
    // A felt piano picks it at the end, its filter closing all the same.
    { id: 'lanterns-ember', name: 'Ember', color: 'teal', bars: 8, sounds: { 2: { preset: 'builtin-keys-felt', sound: { gain: 1.4 } } }, lanes: { 2: picking(0.7), 3: GLOCK_SPARSE }, drums: EMBER_BEATS,
      automation: { 2: { cutoff: ramp(BARS_8, 5000, 600), reverbSend: ramp(BARS_8, 0.3, 0.9) }, 3: { level: ramp(BARS_8, 1.4, 0.5) } } },
    { id: 'lanterns-last', name: 'Last Light', color: 'blue', bars: 8, sounds: { 2: { preset: 'builtin-keys-felt', sound: { gain: 1.4 } } }, lanes: { 2: picking(0.55), 3: GLOCK_SPARSE }, drums: nothing,
      automation: { 2: { cutoff: held(BARS_8, 600), reverbSend: held(BARS_8, 0.9) }, 3: { level: held(BARS_8, 0.5), auxBSend: held(BARS_8, 0.9) } } },
  ],
  // 176 bars at 2.4 seconds a bar: seven minutes and two seconds.
  order: [
    ['lanterns-drift', 1], ['lanterns-glow', 3], ['lanterns-gather', 2], ['lanterns-hush', 1], ['lanterns-rise', 1], ['lanterns-storm', 4],
    ['lanterns-break', 1], ['lanterns-rise', 1], ['lanterns-storm', 4], ['lanterns-fall', 1], ['lanterns-ember', 1], ['lanterns-last', 2],
  ],
};

// ---------------------------------------------------------------- Silver Satellite (space disco, 4/4)
// Five minutes in A minor, after the space disco of the late seventies and its revival: an octave
// bass bouncing between a note and the one above, four on the floor with open hats on the off-beats
// and syndrum-style tom fills, a string machine through a slow phaser, a sequencer arpeggio into a
// dotted-eighth echo, a clavinet chopping the off-beats, and a lead that glides between its notes
// with a vibrato. It begins with a beatless countdown at 96 BPM (the scene's own tempo) and lifts off
// at 120. The breaks are made by muting parts in their scenes, their notes left in place: the
// Starfield is the groove without its bass, arpeggio, kick and clap.

const DISCO_CHORDS: Record<string, { root: string; arp: string[]; strings: string[] }> = {
  Am: { root: 'A2', arp: ['A3', 'C4', 'E4'], strings: ['A3', 'C4', 'E4'] },
  C: { root: 'C3', arp: ['C4', 'E4', 'G4'], strings: ['G3', 'C4', 'E4'] },
  F: { root: 'F2', arp: ['F3', 'A3', 'C4'], strings: ['A3', 'C4', 'F4'] },
  G: { root: 'G2', arp: ['G3', 'B3', 'D4'], strings: ['B3', 'D4', 'G4'] },
  Em: { root: 'E2', arp: ['E3', 'G3', 'B3'], strings: ['B3', 'E4', 'G4'] },
  E: { root: 'E2', arp: ['E3', 'G#3', 'B3'], strings: ['B3', 'E4', 'G#4'] },
  Dm: { root: 'D2', arp: ['D3', 'F3', 'A3'], strings: ['A3', 'D4', 'F4'] },
};
const ORBIT = ['Am', 'C', 'F', 'G', 'Am', 'C', 'Dm', 'E'];
const NEBULA = ['F', 'G', 'Em', 'Am', 'F', 'G', 'E', 'E'];
// The octave bass: eighths, the low note on the beat and the one above on the off-beat.
const octaveBass = (chords: string[]) => chords.map((name): Placed[] => Array.from({ length: 8 }, (_, eighth): Placed => {
  const root = DISCO_CHORDS[name].root;
  return [eighth * 2, eighth % 2 ? up(root, 12) : root, 1, eighth % 2 ? 0.75 : 0.95];
}));
const discoArp = (chords: string[]) => chords.map((name): Placed[] => [[0, DISCO_CHORDS[name].arp, 16, 0.8]]);
const discoStrings = (chords: string[]) => chords.map((name): Placed[] => [[0, DISCO_CHORDS[name].strings, 16, 0.7]]);
// The clavinet's chop: an octave above the strings, on the sixteenths either side of the beats.
const clav = (chords: string[]) => chords.map((name): Placed[] => {
  const chord = DISCO_CHORDS[name].strings.map(note => up(note, 12));
  return [[3, chord, 1, 0.6], [6, chord, 1, 0.75], [11, chord, 1, 0.6], [14, chord, 1, 0.75]];
});
const THEME: Placed[][] = [
  [[0, 'E5', 2], [2, 'A5', 2], [4, 'G5', 2], [6, 'E5', 2], [8, 'C5', 4], [12, 'D5', 4]],
  [[0, 'E5', 6], [6, 'G5', 2], [8, 'E5', 8]],
  [[0, 'F5', 2], [2, 'A5', 2], [4, 'C6', 4], [8, 'A5', 2], [10, 'G5', 2], [12, 'F5', 4]],
  [[0, 'D5', 12], [12, 'B4', 2], [14, 'D5', 2]],
  [[0, 'E5', 2], [2, 'A5', 2], [4, 'G5', 2], [6, 'E5', 2], [8, 'C5', 4], [12, 'E5', 4]],
  [[0, 'G5', 4], [4, 'E5', 2], [6, 'G5', 2], [8, 'C6', 8]],
  [[0, 'A5', 4], [4, 'F5', 4], [8, 'D5', 2], [10, 'E5', 2], [12, 'F5', 4]],
  [[0, 'G#5', 8], [8, 'B5', 4], [12, 'E5', 4]],
];
// Long notes the lead glides between.
const NEBULA_LINE: Placed[][] = [
  [[0, 'A5', 8], [8, 'C6', 8]], [[0, 'B5', 16]], [[0, 'G5', 8], [8, 'B5', 8]], [[0, 'C6', 8], [8, 'A5', 8]],
  [[0, 'A5', 16]], [[0, 'D6', 8], [8, 'B5', 8]], [[0, 'G#5', 16]], [[0, 'B5', 8], [8, 'E5', 8]],
];
// Two bars that go round under the Starfield's eight, deep in the hall.
const STARFIELD_CALL: Placed[][] = [[[0, 'C6', 4, 0.7], [4, 'B5', 4, 0.65], [8, 'G5', 8, 0.7]], [[0, 'E5', 8, 0.65], [8, 'A5', 8, 0.6]]];
const COUNTDOWN_LINE: Placed[][] = [[], [], [], [], [[0, 'E5', 16, 0.6]], [[0, 'G5', 8, 0.6], [8, 'E5', 8, 0.6]], [[0, 'D5', 16, 0.65]], [[0, 'G#4', 16, 0.7]]];

// Closed hats on the sixteenths between, the quiet ones left to chance; open hats on the off-beats.
const DISCO_HATS: Array<[number, number, number?, number?]> = [0, 1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15].map((step): [number, number, number, number] => [step, step % 4 === 0 ? 0.35 : 0.2, 1, step % 4 === 0 ? 1 : 0.6]);
const OFFBEATS: Array<[number, number]> = [2, 6, 10, 14].map((step): [number, number] => [step, 0.5]);
const DISCO_BEAT: Hits = { kick: [0, 4, 8, 12], clap: [4, 12], openHH: OFFBEATS, closedHH: DISCO_HATS };
// The syndrum-style fill: the high tom, then the low tom running down into the next bar.
const DISCO_FILL: Hits = { ...DISCO_BEAT, clap: [4], openHH: OFFBEATS.slice(0, 2), ride: [[8, 0.8], [10, 0.8]], snare2: [[12, 0.85], [13, 0.85], [14, 0.9], [15, 0.95]] };
const discoBars = (beat: Hits, crash: boolean): Hits[] => [crash ? { ...beat, crash: [0] } : beat, beat, beat, beat, beat, beat, beat, DISCO_FILL];
// The countdown's last bar: a snare roll that gets harder and faster into the lift-off.
const LAUNCH_ROLL: Hits = { snare: [[0, 0.3], [4, 0.4], [8, 0.5], [10, 0.55], [12, 0.65, 2], [13, 0.75, 2], [14, 0.85, 3], [15, 1, 3]] };
const STAR_HATS: Hits = { ...DISCO_BEAT, openHH: OFFBEATS.map(([step]): [number, number] => [step, 0.3]) };
const TRANSMIT: Hits = { kick: [0, 4, 8, 12], clap: [4, 12], closedHH: DISCO_HATS, ride: [[3, 0.6], [7, 0.6]], snare2: [[11, 0.7], [15, 0.7]] };
const TRANSMIT_ROLL: Hits = { kick: [0, 4, 8, 12], snare: Array.from({ length: 16 }, (_, step): [number, number, number] => [step, 0.5 + step * 0.03, step >= 12 ? 2 : 1]) };
// Logic Rhythm, a guest drum machine by Aaron Van Dorn: each of its tracks plays where two of its six
// clocks meet through a logic gate. It takes its whole rack as its settings, so these are written in
// its own shape, after patterns it comes with; the tempo is always the song's.
const LR_VOICES: Record<string, string> = { kick: 'kick', snare: 'snare', clap: 'clap', chat: 'chatClosed', ohat: 'chatOpen', tom: 'tom', rim: 'rim' };
const lrClock = (division: number, offset = 0) => ({ division, offset, lfo: false });
const lrTrack = (id: string, name: string, clockA: number, clockB: number, gate: 'AND' | 'OR' | 'XOR', vol: number, mute = false) => ({
  id, name, clockA, clockB, gate, vol, mute, solo: false, velocity: 1, velocityLfo: false, velocityLfoAmt: 0,
  swingAmt: 0, swingLfo: false, swingLfoAmt: 0, accent: false, nudge: 0, voice: LR_VOICES[id],
});
const lrRack = (clocks: Array<ReturnType<typeof lrClock>>, tracks: Array<ReturnType<typeof lrTrack>>, steps = 16) => ({ clocks, tracks, steps, bpm: 120, swingPct: 0, lfoEnabled: false, lfoPeriod: 45, lfoDepth: 0.4 });
// Odd clocks that never share a beat: a drifting, weightless rhythm for the Starfield.
const LR_POLYRHYTHM = lrRack([3, 5, 7, 9, 11, 13].map(division => lrClock(division)), [
  lrTrack('kick', 'KICK', 0, 2, 'AND', 0.8, true), lrTrack('snare', 'SNARE', 1, 3, 'XOR', 0.45), lrTrack('clap', 'CLAP', 2, 4, 'OR', 0.35),
  lrTrack('chat', 'CL HAT', 0, 1, 'XOR', 0.4), lrTrack('ohat', 'OP HAT', 3, 5, 'OR', 0.35), lrTrack('tom', 'TOM', 4, 5, 'XOR', 0.55), lrTrack('rim', 'RIM', 1, 2, 'OR', 0.35),
], 32);
// Off-beat hats and a ticking rim over the Transmission's beat; its own kick is left out.
const LR_TECHNO = lrRack([lrClock(4), lrClock(4, 2), lrClock(1), lrClock(2), lrClock(5), lrClock(16, 4)], [
  lrTrack('kick', 'KICK', 0, 2, 'AND', 0.95, true), lrTrack('snare', 'SNARE', 1, 2, 'AND', 0.4, true), lrTrack('clap', 'CLAP', 1, 2, 'AND', 0.35, true),
  lrTrack('chat', 'CL HAT', 3, 2, 'AND', 0.4), lrTrack('ohat', 'OP HAT', 1, 2, 'AND', 0.55), lrTrack('tom', 'TOM', 4, 0, 'XOR', 0.4, true), lrTrack('rim', 'RIM', 2, 2, 'AND', 0.18),
]);
// A tom and a rim cutting across the Hyperdrive's four on the floor.
const LR_HYPER = lrRack([lrClock(1), lrClock(2), lrClock(3), lrClock(4), lrClock(5), lrClock(8, 4)], [
  lrTrack('kick', 'KICK', 3, 0, 'AND', 0.95, true), lrTrack('snare', 'SNARE', 4, 0, 'AND', 0.5, true), lrTrack('clap', 'CLAP', 4, 0, 'AND', 0.75, true),
  lrTrack('chat', 'CL HAT', 0, 0, 'AND', 0.3, true), lrTrack('ohat', 'OP HAT', 0, 3, 'XOR', 0.4), lrTrack('tom', 'TOM', 3, 2, 'XOR', 0.55), lrTrack('rim', 'RIM', 2, 4, 'OR', 0.35),
]);
const RHYTHM_GUEST: SongGuest = { id: 'c0000000-0000-4000-8000-000000000002', url: featured('Logic Rhythm'), name: 'Logic Rhythm', sends: { reverb: 0.25, auxA: 0.2 } };

const REENTRY_BEATS: Hits[] = [1, 0.8, 0.6, 0.4].map((level): Hits => ({ kick: [[0, level], [4, level], [8, level], [12, level]], openHH: OFFBEATS.map(([step]): [number, number] => [step, level * 0.4]) }));

const SILVER_SATELLITE: SampleSong = {
  id: 'silver-satellite', name: 'Silver Satellite', genre: 'Space disco, 5 minutes',
  hint: 'Five minutes of space disco in A minor: a beatless countdown at its own 96 BPM, then 120 with an octave bass, four on the floor, a string machine through a phaser, a sequencer arpeggio, a clavinet, a gliding lead with a vibrato and tom fills, breaks made by muting parts in their scenes, instruments that change between scenes, and Logic Rhythm, a guest drum machine, playing another pattern in each of three scenes',
  tempo: 120, kit: 'linndrum', drumVolume: 0.56, level: 0.53, guests: [RHYTHM_GUEST],
  lanes: [
    { preset: 'builtin-bass-101', name: 'Octave Bass', octaveShift: -1, sound: { duck: 0.3, fxSends: { reverb: 0 } } },
    { preset: 'builtin-keys-polysix', name: 'Starship Arp', sound: { gain: 1.4, arpeggiator: { enabled: true, mode: 'up', rate: '1/16', gate: 0.45, octaves: 2 }, duck: 0.2, fxSends: { reverb: 0.15, auxA: 0.35 } } },
    // A string machine: the ensemble thickened by a third copy and swept by the shared phaser.
    { preset: 'builtin-pad-strings', name: 'String Machine', sound: { unison: { voices: 3, detune: 0.25, mix: 0.8 }, duck: 0.25, fxSends: { reverb: 0.35, phaser: 0.6 } } },
    { preset: 'builtin-lead-odyssey', name: 'Magic Lead', sound: { gain: 2.1, ...glide(0.08), ...vibrato(0.2, 6), fxSends: { reverb: 0.2, auxA: 0.25, auxB: 0.2 } } },
    // Harder is brighter: the velocity opens the filter.
    { preset: 'builtin-keys-fm-clavisynth', name: 'Clav', sound: { gain: 1.2, pan: -0.25, modMatrix: [{ source: 'velocity', destination: 'filter', depth: 0.25 }], inserts: { tone: 0.25 }, fxSends: { reverb: 0.1, delay: 0.1 } } },
  ],
  // The clap rings out into the hall, the hats a little, the kick not at all; the toms either side.
  drums: { kick: { reverbSend: 0 }, closedHH: { reverbSend: 0.3 }, openHH: { reverbSend: 0.5 }, snare2: { pan: -0.3 }, ride: { pan: 0.3 } },
  drumSends: { reverb: 0.25 },
  effects: {
    phaser: { enabled: true, rate: 0.2, depth: 0.7, feedback: 0.5, mix: 0.5 },
    delay: { enabled: true, time: 0.375, feedback: 0.4, mix: 0.25, sync: '1/8d', color: 0.3, wow: 0.15 },
    reverb: { enabled: true, kind: 'hall', decay: 3, mix: 0.3, preDelay: 0.02, damping: 0.35 },
    aux: [{ kind: 'echo', level: 0.55, main: 0.375, shape: 0.45, sync: '1/8d' }, { kind: 'hall', level: 0.8, main: 4, shape: 0.3 }],
  },
  scenes: [
    // No drums until the last bar: the arpeggio's filter opens, the strings swell, the lead glides in.
    { id: 'satellite-countdown', name: 'Countdown', color: 'blue', bars: 8, tempo: 96,
      lanes: { 2: discoArp(ORBIT), 3: discoStrings(ORBIT), 4: COUNTDOWN_LINE },
      drums: [{}, {}, {}, {}, {}, {}, {}, LAUNCH_ROLL],
      // The launch roll climbs in pitch.
      drumAutomation: { snare: { tune: segment(BARS_8, 112, ramp(16, -0.4, 0.6)) } },
      automation: { 2: { cutoff: ramp(BARS_8, 300, 4000) }, 3: { level: ramp(BARS_8, 0.2, 0.75) }, 4: { auxBSend: held(BARS_8, 0.6) } } },
    { id: 'satellite-liftoff', name: 'Lift-off', color: 'teal', bars: 8,
      lanes: { 1: octaveBass(ORBIT), 2: discoArp(ORBIT), 3: discoStrings(ORBIT), 5: [[], [], [], [], ...clav(ORBIT).slice(4)] },
      // The open hats ring longer as the scene goes on.
      drumAutomation: { openHH: { extra: ramp(BARS_8, 0.25, 0.85) } },
      drums: discoBars(DISCO_BEAT, true) },
    { id: 'satellite-orbit', name: 'Orbit', color: 'violet', bars: 8,
      lanes: { 1: octaveBass(ORBIT), 2: discoArp(ORBIT), 3: discoStrings(ORBIT), 4: THEME, 5: clav(ORBIT) },
      // The tom fill at the end of the eight bars runs across the stereo field.
      drumAutomation: { snare2: { pan: segment(BARS_8, 124, [-0.9, -0.3, 0.3, 0.9]) } },
      drums: discoBars(DISCO_BEAT, true) },
    // The groove with its bass, arpeggio, kick and clap muted here, and the lead's two bars echoing.
    { id: 'satellite-starfield', name: 'Starfield', color: 'blue', bars: 8, laneBars: { 4: 2 },
      guests: { [RHYTHM_GUEST.id]: { volume: 0.35, state: LR_POLYRHYTHM } },
      lanes: { 1: octaveBass(ORBIT), 2: discoArp(ORBIT), 3: discoStrings(ORBIT), 4: STARFIELD_CALL },
      drums: [...Array<Hits>(7).fill(STAR_HATS), { ...STAR_HATS, ...DISCO_FILL, kick: DISCO_BEAT.kick }],
      mutes: { lanes: [1, 2], drums: ['kick', 'clap'] },
      automation: { 4: { auxBSend: held(32, 0.7), auxASend: held(32, 0.5) } } },
    // The bridge: through F, G and E minor to the E major that leads home, the lead gliding over long notes.
    // The lead softer, for the long notes it glides between.
    { id: 'satellite-nebula', name: 'Nebula', color: 'pink', bars: 8,
      sounds: { 4: { preset: 'builtin-lead-soft', sound: { gain: 2, ...glide(0.1), ...vibrato(0.2, 6) } } },
      lanes: { 1: octaveBass(NEBULA), 2: discoArp(NEBULA), 3: discoStrings(NEBULA), 4: NEBULA_LINE, 5: clav(NEBULA) },
      drums: discoBars({ ...DISCO_BEAT, openHH: [] }, true),
      automation: { 2: { cutoff: ramp(BARS_8, 1500, 6000) } } },
    // Four bars of drums and the bass, the arpeggio opening like a rising signal, and a snare roll.
    { id: 'satellite-transmission', name: 'Transmission', color: 'green', bars: 4,
      guests: { [RHYTHM_GUEST.id]: { volume: 0.5, state: LR_TECHNO } },
      lanes: { 1: octaveBass(['Am', 'Am', 'Am', 'Am']), 2: discoArp(['Am', 'Am', 'Am', 'Am']) },
      drums: [TRANSMIT, TRANSMIT, TRANSMIT, TRANSMIT_ROLL],
      automation: { 2: { cutoff: ramp(64, 400, 8000) } } },
    // Everything at once, brighter and dirtier.
    // The arpeggio on a zappier Pro One, and Logic Rhythm's toms across the beat.
    { id: 'satellite-hyperdrive', name: 'Hyperdrive', color: 'red', bars: 8,
      sounds: { 2: { preset: 'builtin-pluck-pro', sound: { arpeggiator: { enabled: true, mode: 'up', rate: '1/16', gate: 0.45, octaves: 2 } } } },
      guests: { [RHYTHM_GUEST.id]: { volume: 0.4, state: LR_HYPER } },
      lanes: { 1: octaveBass(ORBIT), 2: discoArp(ORBIT), 3: discoStrings(ORBIT), 4: THEME, 5: clav(ORBIT) },
      // The hats get brighter all the way.
      drumAutomation: { closedHH: { tone: ramp(BARS_8, 0.4, 1) } },
      drums: discoBars({ ...DISCO_BEAT, openHH: OFFBEATS.map(([step]): [number, number] => [step, 0.65]) }, true).map((bar, index) => (index === 4 ? { ...bar, crash: [0] } : bar)),
      automation: { 1: { drive: held(BARS_8, 0.3) }, 2: { cutoff: held(BARS_8, 7000) }, 4: { auxASend: held(BARS_8, 0.4) } } },
    // The arpeggio closing, the kick fading out, the lead's last note held.
    { id: 'satellite-reentry', name: 'Re-entry', color: 'blue', bars: 8,
      lanes: { 2: discoArp(ORBIT), 3: discoStrings([...ORBIT.slice(0, 7), 'Am']), 4: [[], [], [], [], [], [], [[0, 'E5', 16, 0.6]], [[0, 'A4', 16, 0.55]]] },
      drums: [...REENTRY_BEATS, {}, {}, {}, {}],
      // The open hats dull as the signal fades.
      drumAutomation: { openHH: { tone: ramp(BARS_8, 0.8, 0.2) } },
      automation: { 2: { cutoff: ramp(BARS_8, 5000, 300) }, 3: { level: ramp(BARS_8, 0.75, 0.2) } } },
  ],
  // The countdown's 8 bars at 96 BPM are 20 seconds; the other 140 bars at 120 are 280: five minutes.
  order: [
    ['satellite-countdown', 1], ['satellite-liftoff', 2], ['satellite-orbit', 2], ['satellite-starfield', 1], ['satellite-liftoff', 1],
    ['satellite-orbit', 2], ['satellite-nebula', 2], ['satellite-starfield', 1], ['satellite-transmission', 1], ['satellite-hyperdrive', 3],
    ['satellite-orbit', 2], ['satellite-reentry', 1],
  ],
};

// ---------------------------------------------------------------- Long Ascent (progressive house, 4/4)
// Built the way Eric Prydz's Opus is built, on a sequence of its own: one figure through D minor,
// B flat, F and C, two bars a chord, that begins as four notes a bar behind a closed filter and over
// five minutes gains notes (eighths, then sixteenths, then leaping an octave on every other one)
// while the filter opens, the kick, an off-beat bass, a counter-figure and strings come in, until a
// long breakdown, a snare roll, and the summit, where a supersaw takes the chords. Then it closes
// down the way it opened. The tune is not Opus's: only the way of building it is borrowed.

const ASCENT_CHORDS: Record<string, string[]> = {
  Dm: ['D4', 'F4', 'A4', 'D5'], Bb: ['D4', 'F4', 'A#4', 'D5'], F: ['C4', 'F4', 'A4', 'C5'], C: ['C4', 'E4', 'G4', 'C5'], A: ['C#4', 'E4', 'A4', 'C#5'],
};
const ASCENT_ROOTS: Record<string, string> = { Dm: 'D2', Bb: 'A#1', F: 'F2', C: 'C2', A: 'A1' };
const ASCENT = ['Dm', 'Dm', 'Bb', 'Bb', 'F', 'F', 'C', 'C'];
const ASCENT_BREAK = ['Bb', 'Bb', 'C', 'C', 'Dm', 'Dm', 'A', 'A'];
// Which of the chord's four notes each sixteenth plays.
const FIGURE = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 3, 1, 2];
// The figure at one note in `every` sixteenths, each held as long as the gap; `wide` puts every other note up an octave.
const figure = (chords: string[], every: 1 | 2 | 4, wide = false) => chords.map((name): Placed[] => FIGURE.flatMap((index, step): Placed[] => {
  if (step % every) return [];
  const note = ASCENT_CHORDS[name][index];
  return [[step, wide && step % 2 ? up(note, 12) : note, every === 4 ? 3 : every, step % 4 === 0 ? 0.9 : 0.7]];
}));
const offBass = (chords: string[]) => chords.map((name): Placed[] => [2, 6, 10, 14].map((step): Placed => [step, ASCENT_ROOTS[name], 2, 0.9]));
// The counter-figure: every third sixteenth, an octave up, so it turns against the bar.
const counter = (chords: string[]) => chords.map((name): Placed[] => [0, 3, 6, 9, 12].map((step, index): Placed => [step, up(ASCENT_CHORDS[name][index % 4], 12), 1, index === 0 ? 0.7 : 0.55]));
const ascentStrings = (chords: string[]) => chords.map((name): Placed[] => [[0, ASCENT_CHORDS[name].slice(0, 3).map(note => up(note, -12)).concat(ASCENT_CHORDS[name][3]), 16, 0.6]]);
// The summit's chords on the supersaw, pushed against the beat.
const summitChords = ASCENT.map((name): Placed[] => {
  const chord = ASCENT_CHORDS[name].slice(1).map(note => up(note, 12));
  return [[0, chord, 3, 0.95], [3, chord, 3, 0.8], [6, chord, 4, 0.9], [10, chord, 2, 0.75], [12, chord, 4, 0.85]];
});
const BREAK_LINE: Placed[][] = [
  [[0, 'F5', 8, 0.7], [8, 'D5', 8, 0.65]], [[0, 'A#5', 16, 0.7]], [[0, 'G5', 8, 0.7], [8, 'E5', 8, 0.65]], [[0, 'C6', 16, 0.75]],
  [[0, 'A5', 8, 0.7], [8, 'F5', 8, 0.7]], [[0, 'D6', 16, 0.8]], [[0, 'C#6', 8, 0.8], [8, 'E6', 8, 0.85]], [[0, 'A5', 16, 0.8]],
];
const ASCENT_HATS: Array<[number, number, number?, number?]> = Array.from({ length: 16 }, (_, step): [number, number, number, number] => [step, step % 4 === 2 ? 0.3 : 0.18, 1, step % 2 ? 0.6 : 1]);
const ASCENT_KICK: Hits = { kick: [0, 4, 8, 12] };
const ASCENT_GROOVE: Hits = { ...ASCENT_KICK, clap: [4, 12], closedHH: ASCENT_HATS, openHH: [2, 6, 10, 14].map((step): [number, number] => [step, 0.45]) };
const ASCENT_FILL: Hits = { ...ASCENT_GROOVE, snare: [[12, 0.6], [13, 0.7], [14, 0.8, 2], [15, 0.9, 2]] };
const ascentBars = (beat: Hits, crash = true): Hits[] => [crash ? { ...beat, crash: [0] } : beat, ...Array<Hits>(6).fill(beat), { ...beat, ...ASCENT_FILL, kick: beat.kick ?? [] }];
// The lift: the snare in quarters, eighths, sixteenths and then rolled, harder all the way.
const LIFT_ROLL: Hits[] = Array.from({ length: 8 }, (_, bar): Hits => {
  const every = bar < 2 ? 4 : bar < 4 ? 2 : 1;
  return { snare: Array.from({ length: 16 / every }, (_, index): [number, number, number] => [index * every, Number((0.35 + bar * 0.08 + index * 0.003).toFixed(3)), bar === 7 ? 2 : 1]) };
});

const LONG_ASCENT: SampleSong = {
  id: 'long-ascent', name: 'Long Ascent', genre: 'Progressive house, after Opus',
  hint: 'Five minutes of progressive house at 126 BPM, built the way Eric Prydz\'s Opus is built but on a tune of its own: one sequence that gains notes and opens its filter by automation, section by section, while the kick, an off-beat bass, a counter-figure turning against the bar and strings come in, a long breakdown with a snare roll, and a summit where a supersaw takes the chords',
  tempo: 126, kit: 'punchy-modern', drumVolume: 0.5, level: 0.5,
  lanes: [
    { preset: 'builtin-bass-sub', name: 'Off-beat Bass', sound: { duck: 0.4, fxSends: { reverb: 0 } } },
    { preset: 'builtin-pluck', name: 'Sequence', sound: { duck: 0.2, fxSends: { reverb: 0.25, auxA: 0.35 } } },
    { preset: 'builtin-pad-cs80', name: 'Strings', sound: { duck: 0.3, fxSends: { reverb: 0.5, auxB: 0.3 } } },
    { preset: 'builtin-lead-supersaw', name: 'Summit Saw', sound: { duck: 0.3, gain: 0.8, fxSends: { reverb: 0.35, delay: 0.15 } } },
    { preset: 'builtin-pluck-blip', name: 'Counter', sound: { pan: 0.3, fxSends: { delay: 0.35, reverb: 0.2 } } },
  ],
  drums: { kick: { reverbSend: 0 }, openHH: { reverbSend: 0.4 } },
  drumSends: { reverb: 0.2 },
  effects: {
    delay: { enabled: true, time: 0.357, feedback: 0.45, mix: 0.25, sync: '1/8d', color: 0.35 },
    reverb: { enabled: true, kind: 'hall', decay: 4, mix: 0.3, preDelay: 0.03, damping: 0.3 },
    aux: [{ kind: 'echo', level: 0.55, main: 0.357, shape: 0.45, sync: '1/8d' }, { kind: 'hall', level: 0.85, main: 5, shape: 0.3 }],
  },
  scenes: [
    // Four notes a bar behind a closed filter, and nothing else.
    { id: 'ascent-seed', name: 'Seed', color: 'blue', bars: 8, lanes: { 2: figure(ASCENT, 4) }, drums: Array(8).fill({}),
      automation: { 2: { cutoff: ramp(BARS_8, 350, 900) } } },
    // Eighths, and the hats.
    { id: 'ascent-sprout', name: 'Sprout', color: 'teal', bars: 8, lanes: { 2: figure(ASCENT, 2) },
      drums: [{}, {}, {}, {}, ...Array<Hits>(3).fill({ closedHH: ASCENT_HATS }), { closedHH: ASCENT_HATS, snare: [[12, 0.4], [14, 0.5]] }],
      // The hats' tone opens with the filter, section by section: here from dull to a little brighter.
      drumAutomation: { closedHH: { tone: ramp(BARS_8, 0.3, 0.5) } },
      automation: { 2: { cutoff: ramp(BARS_8, 900, 1600) } } },
    // Sixteenths, the kick and the off-beat bass.
    { id: 'ascent-pulse', name: 'Pulse', color: 'green', bars: 8, lanes: { 1: offBass(ASCENT), 2: figure(ASCENT, 1) },
      drums: ascentBars({ ...ASCENT_KICK, closedHH: ASCENT_HATS }),
      drumAutomation: { closedHH: { tone: ramp(BARS_8, 0.5, 0.65) } },
      automation: { 2: { cutoff: ramp(BARS_8, 1600, 2500) } } },
    { id: 'ascent-growth', name: 'Growth', color: 'violet', bars: 8, lanes: { 1: offBass(ASCENT), 2: figure(ASCENT, 1), 5: counter(ASCENT) },
      drums: ascentBars(ASCENT_GROOVE),
      drumAutomation: { closedHH: { tone: ramp(BARS_8, 0.65, 0.8) }, openHH: { extra: ramp(BARS_8, 0.3, 0.6) } },
      automation: { 2: { cutoff: ramp(BARS_8, 2500, 4000) } } },
    // The figure leaps an octave on every other note; the strings come in.
    { id: 'ascent-canopy', name: 'Canopy', color: 'pink', bars: 8, lanes: { 1: offBass(ASCENT), 2: figure(ASCENT, 1, true), 3: ascentStrings(ASCENT), 5: counter(ASCENT) },
      drums: ascentBars(ASCENT_GROOVE),
      drumAutomation: { closedHH: { tone: ramp(BARS_8, 0.8, 0.95) }, openHH: { extra: ramp(BARS_8, 0.6, 0.9) } },
      automation: { 2: { cutoff: ramp(BARS_8, 4000, 6000) } } },
    // The drums go; the strings and a slow line on the saw over the figure in eighths, the filter half closed.
    // The slow line on a soft lead, saving the saw for the summit.
    { id: 'ascent-breakdown', name: 'Breakdown', color: 'blue', bars: 8, sounds: { 4: { preset: 'builtin-lead-soft', sound: { gain: 1.5, ...glide(0.1), ...vibrato(0.2, 5) } } }, lanes: { 2: figure(ASCENT_BREAK, 2), 3: ascentStrings(ASCENT_BREAK), 4: BREAK_LINE },
      drums: Array(8).fill({}),
      automation: { 2: { cutoff: held(BARS_8, 1400) }, 4: { level: held(BARS_8, 0.5), auxBSend: held(BARS_8, 0.6) } } },
    // The snare rolls in, the figure back in sixteenths, its filter opening all the way.
    { id: 'ascent-lift', name: 'Lift', color: 'teal', bars: 8, lanes: { 2: figure(ASCENT_BREAK, 1), 3: ascentStrings(ASCENT_BREAK), 5: counter(ASCENT_BREAK) },
      drums: LIFT_ROLL,
      // The snare rolls up in pitch and washes out into the summit.
      drumAutomation: { snare: { tune: ramp(BARS_8, -0.5, 0.6), reverbSend: ramp(BARS_8, 0.3, 1) } },
      automation: { 2: { cutoff: ramp(BARS_8, 1400, 9000) }, 3: { level: ramp(BARS_8, 0.4, 0.9) } } },
    { id: 'ascent-summit', name: 'Summit', color: 'red', bars: 8, lanes: { 1: offBass(ASCENT), 2: figure(ASCENT, 1, true), 3: ascentStrings(ASCENT), 4: summitChords, 5: counter(ASCENT) },
      drums: ascentBars({ ...ASCENT_GROOVE, ride: [[2, 0.4], [6, 0.4], [10, 0.4], [14, 0.4]] }).map((bar, index) => (index === 4 ? { ...bar, crash: [0] } : bar)),
      automation: { 2: { cutoff: held(BARS_8, 9000) } } },
    // Down the way it came: the bass and the counter-figure go, the filter closes.
    { id: 'ascent-afterglow', name: 'Afterglow', color: 'violet', bars: 8, lanes: { 2: figure(ASCENT, 2), 3: ascentStrings(ASCENT) },
      drums: [ASCENT_GROOVE, ASCENT_GROOVE, ASCENT_KICK, ASCENT_KICK, { closedHH: ASCENT_HATS }, { closedHH: ASCENT_HATS }, {}, {}],
      // The hats go dull again, the way the filter closes.
      drumAutomation: { closedHH: { tone: ramp(BARS_8, 0.9, 0.3) } },
      automation: { 2: { cutoff: ramp(BARS_8, 5000, 1200) }, 3: { level: ramp(BARS_8, 0.8, 0.4) } } },
    { id: 'ascent-last', name: 'Last Note', color: 'blue', bars: 8, lanes: { 2: [...figure(ASCENT, 4).slice(0, 7), [[0, 'D4', 16, 0.7]]], 3: [...ascentStrings(ASCENT).slice(0, 7), [[0, ['D3', 'F3', 'A3', 'D4'], 16, 0.55]]] },
      drums: Array(8).fill({}),
      automation: { 2: { cutoff: ramp(BARS_8, 1200, 350) }, 3: { level: ramp(BARS_8, 0.4, 0.05) } } },
  ],
  // 160 bars at 126 BPM: five minutes and five seconds.
  order: [
    ['ascent-seed', 2], ['ascent-sprout', 2], ['ascent-pulse', 2], ['ascent-growth', 2], ['ascent-canopy', 2], ['ascent-breakdown', 2],
    ['ascent-lift', 1], ['ascent-summit', 4], ['ascent-canopy', 1], ['ascent-afterglow', 1], ['ascent-last', 1],
  ],
};

// Edge of the Room: dance-punk in the way LCD Soundsystem builds a song, on parts of its own. One
// riff on Surge XT's engine that never stops, everything else arriving a section at a time, a
// cowbell from the start, and the Surge patches' macros opening as it builds (docs/SURGE_XT_PLAN.md).
const EDGE_SHIFT = [0, 0, -4, -2];
const EDGE_RIFF: Placed[] = [[0, 'E1', 1, 1], [2, 'E1', 1, 0.75], [3, 'E2', 1, 0.9], [4, 'E1', 1, 0.8], [6, 'G1', 1, 0.85], [7, 'E1', 1, 0.7],
  [8, 'E1', 1, 1], [10, 'E1', 1, 0.75], [11, 'E2', 1, 0.9], [12, 'D2', 1, 0.8], [14, 'B1', 1, 0.85], [15, 'A1', 1, 0.75]];
const edgeBass = (bars = 8): Placed[][] => Array.from({ length: bars }, (_, bar) => moved(EDGE_RIFF, EDGE_SHIFT[bar % 4]));
const EDGE_CHORDS = [['E4', 'G4', 'B4'], ['E4', 'G4', 'B4'], ['C4', 'E4', 'G4'], ['D4', 'F#4', 'A4']];
const edgeStabs = (velocity = 0.8): Placed[][] => Array.from({ length: 8 }, (_, bar) => [2, 6, 10, 14].map((step): Placed => [step, EDGE_CHORDS[bar % 4], 1, step === 14 ? velocity + 0.1 : velocity]));
const EDGE_PIANO = [['E3', 'B3', 'E4', 'G4'], ['E3', 'B3', 'E4', 'G4'], ['C3', 'G3', 'C4', 'E4'], ['D3', 'A3', 'D4', 'F#4']];
const edgePiano = (velocity = 0.85): Placed[][] => Array.from({ length: 8 }, (_, bar) => [0, 4, 8, 12].map((step): Placed => [step, EDGE_PIANO[bar % 4], 3, step === 0 ? velocity + 0.1 : velocity, strum(0.08)]));
// Two bars that turn round against the eight: the 303 nags on one note and slides up to the next.
const EDGE_NAG: Placed[][] = [
  [[0, 'B3', 1, 0.9], [2, 'B3', 1, 0.7], [3, 'B3', 1, 0.8], [5, 'B3', 1, 0.7], [6, 'D4', 2, 0.9, { slide: true }], [8, 'B3', 1, 0.9], [10, 'B3', 1, 0.7], [11, 'E4', 2, 0.95, { slide: true }], [14, 'D4', 1, 0.8]],
  [[0, 'B3', 1, 0.9], [2, 'B3', 1, 0.7], [3, 'B3', 1, 0.8], [5, 'A3', 1, 0.7], [6, 'G3', 2, 0.85, { slide: true }], [8, 'A3', 1, 0.9], [10, 'B3', 1, 0.75], [12, 'D4', 4, 0.9, { slide: true }]],
];
const EDGE_DRONE: Placed[][] = Array.from({ length: 8 }, (_, bar): Placed[] => [[0, bar % 4 === 2 ? ['C3', 'G3'] : bar % 4 === 3 ? ['D3', 'A3'] : ['E3', 'B3'], 16, 0.6]]);
const EDGE_COWBELL: Array<[number, number]> = [[0, 0.6], [3, 0.4], [6, 0.5], [8, 0.6], [11, 0.4], [14, 0.5]];
const EDGE_HATS: Array<[number, number]> = Array.from({ length: 16 }, (_, step): [number, number] => [step, step % 4 === 2 ? 0.2 : step % 2 ? 0.25 : 0.35]);
const EDGE_GROOVE: Hits = { kick: [0, 4, 8, 12], snare: [[4, 0.9], [12, 0.95]], closedHH: EDGE_HATS, openHH: [[2, 0.4], [6, 0.4], [10, 0.4], [14, 0.45]], clap: EDGE_COWBELL };
const EDGE_FILL: Hits = { ...EDGE_GROOVE, snare: [[4, 0.9], [12, 0.8], [13, 0.85], [14, 0.9], [15, 1]], openHH: [] };
const edgeBars = (beat: Hits, crash = true): Hits[] => Array.from({ length: 8 }, (_, bar) => (bar === 7 ? EDGE_FILL : bar === 0 && crash ? { ...beat, crash: [0] } : beat));
// Seven-eight, counted two, two and three: the riff and the piano lose their last two sixteenths.
const under14 = (bars: Placed[][]): Placed[][] => bars.map(bar => bar.filter(([step]) => step < 14));
const STUMBLE_BEAT: Hits = { kick: [0, 4, 8], snare: [[4, 0.85], [11, 0.9]], closedHH: EDGE_HATS.filter(([step]) => step < 14), clap: [[0, 0.6], [4, 0.5], [8, 0.6], [11, 0.5]] };
const EDGE_ROLL: Hits[] = Array.from({ length: 8 }, (_, bar): Hits => ({
  kick: bar < 6 ? [0, 4, 8, 12] : [0, 2, 4, 6, 8, 10, 12, 14],
  snare: bar < 4 ? [[12, 0.6]] : bar < 6 ? [0, 4, 8, 12].map((step): [number, number] => [step, 0.5 + bar * 0.05]) : Array.from({ length: 16 }, (_, step): [number, number] => [step, Math.min(1, 0.55 + bar * 0.04 + step * 0.01)]),
  closedHH: EDGE_HATS, clap: EDGE_COWBELL,
}));

const EDGE_OF_THE_ROOM: SampleSong = {
  id: 'edge-of-the-room', name: 'Edge of the Room', genre: 'Dance-punk, Surge XT',
  hint: 'Four minutes of dance-punk at 122 BPM, built the way LCD Soundsystem builds a song but on parts of its own: a bass riff on Surge XT that never stops, a cowbell from the first bar, then clipped Surge stabs, a hammered piano and a nagging 303 arriving a section at a time, a stumble into seven-eight, a break, and a long build where the Surge patches\' macros are automated wide open',
  tempo: 122, kit: 'linndrum', drumSwing: 0.08, drumVolume: 0.45, level: 0.28,
  lanes: [
    { preset: 'builtin-bass', name: 'Punk Bass', sound: { engine: 'surge', surge: { patch: 'punk-bass', macros: [0.25, 0.2, 0, 0, 0, 0, 0, 0] }, duck: 0.2, fxSends: { reverb: 0 } } },
    { preset: 'builtin-pluck-stab', name: 'Clipped Stabs', sound: { gain: 1.1, engine: 'surge', surge: { patch: 'clipped-stab', macros: [0.2, 0.1, 0, 0, 0, 0, 0, 0] }, pan: -0.2, duck: 0.15, fxSends: { reverb: 0.2, auxA: 0.25 } } },
    { preset: 'builtin-keys-m1-piano', name: 'Piano Pound', sound: { pan: 0.2, inserts: { drive: 0.25 }, fxSends: { reverb: 0.25 } } },
    { preset: 'builtin-lead-squelch', name: 'Nag Line', swing: true, sound: { gain: 2, pan: 0.3, fxSends: { delay: 0.3, reverb: 0.15 } } },
    { preset: 'builtin-pad-polysix', name: 'Drone', sound: { gain: 2, duck: 0.3, fxSends: { reverb: 0.4, auxB: 0.35 } } },
  ],
  drums: { kick: { reverbSend: 0 }, clap: { percType: 'cowbell', volume: 0.55, pan: 0.25 }, openHH: { reverbSend: 0.3 }, snare: { reverbSend: 0.6 } },
  drumSends: { reverb: 0.25 },
  effects: {
    delay: { enabled: true, time: 0.369, feedback: 0.35, mix: 0.2, sync: '1/8d', color: 0.45 },
    reverb: { enabled: true, kind: 'room', decay: 1.2, mix: 0.22, preDelay: 0.01, damping: 0.4 },
    aux: [{ kind: 'echo', level: 0.45, main: 0.246, shape: 0.4, sync: '1/8' }, { kind: 'hall', level: 0.7, main: 3, shape: 0.35 }],
  },
  scenes: [
    // The cowbell and the hats, and the riff behind a closed filter, opening.
    { id: 'edge-count', name: 'Count Off', color: 'blue', bars: 8, lanes: { 1: edgeBass() },
      drums: Array.from({ length: 8 }, (_, bar): Hits => (bar < 4 ? { clap: EDGE_COWBELL } : { clap: EDGE_COWBELL, closedHH: EDGE_HATS })),
      automation: { 1: { surgeMacro1: ramp(BARS_8, 0, 0.35), surgeMacro2: held(BARS_8, 0.1) } } },
    // The kick and the snare.
    { id: 'edge-groove', name: 'Groove', color: 'green', bars: 8, lanes: { 1: edgeBass() }, drums: edgeBars(EDGE_GROOVE, false),
      automation: { 1: { surgeMacro1: held(BARS_8, 0.4) } } },
    // Clipped Surge stabs on the off-beats, brightening.
    { id: 'edge-stabs', name: 'Stabs', color: 'teal', bars: 8, lanes: { 1: edgeBass(), 2: edgeStabs() }, drums: edgeBars(EDGE_GROOVE),
      automation: { 2: { surgeMacro1: ramp(BARS_8, 0.1, 0.6) } } },
    // The piano hammers quarter notes; the open hats brighten.
    { id: 'edge-piano', name: 'Piano', color: 'violet', bars: 8, lanes: { 1: edgeBass(), 2: edgeStabs(0.7), 3: edgePiano() }, drums: edgeBars(EDGE_GROOVE),
      drumAutomation: { openHH: { tone: ramp(BARS_8, 0.4, 0.8) } } },
    // The 303 nags over it, two bars round and round, its filter opening each time round.
    { id: 'edge-nag', name: 'Nag', color: 'pink', bars: 8, laneBars: { 4: 2 }, lanes: { 1: edgeBass(), 2: edgeStabs(0.7), 3: edgePiano(0.8), 4: EDGE_NAG }, drums: edgeBars(EDGE_GROOVE),
      automation: { 4: { cutoff: [...ramp(16, 1200, 2200), ...ramp(16, 2200, 3600)] } } },
    // Four bars stumbling in seven-eight, the bass driven harder.
    { id: 'edge-stumble', name: 'Stumble', color: 'red', signature: '7/8', bars: 4, lanes: { 1: under14(edgeBass(4)), 3: under14(edgePiano(0.8).slice(0, 4)) },
      drums: Array<Hits>(4).fill(STUMBLE_BEAT),
      automation: { 1: { surgeMacro2: ramp(4 * 14, 0.3, 0.7) } } },
    // Everything out but the bass, the drone and the cowbell; the 303's lane is another instrument here.
    { id: 'edge-break', name: 'Break', color: 'blue', bars: 8, sounds: { 4: { preset: 'builtin-lead-ms-hollow', sound: { ...glide(0.08) } } },
      lanes: { 1: edgeBass(), 4: [[], [], [], [], [[0, 'B4', 8, 0.6]], [], [[0, 'D5', 8, 0.6]], []], 5: EDGE_DRONE },
      mutes: { drums: ['kick'] }, drums: Array<Hits>(8).fill({ clap: EDGE_COWBELL, kick: [0, 8] }),
      automation: { 1: { surgeMacro1: ramp(BARS_8, 0.4, 0.1) }, 5: { level: ramp(BARS_8, 0.6, 2) } } },
    // The kick doubles, the snare rolls up in pitch, and both Surge patches open all the way.
    { id: 'edge-build', name: 'Build', color: 'violet', bars: 8, lanes: { 1: edgeBass(), 2: edgeStabs(0.75), 5: EDGE_DRONE }, drums: EDGE_ROLL,
      drumAutomation: { snare: { tune: ramp(BARS_8, -0.3, 0.5) } },
      automation: { 1: { surgeMacro1: ramp(BARS_8, 0.1, 1), surgeMacro2: ramp(BARS_8, 0.2, 0.8) }, 2: { surgeMacro1: ramp(BARS_8, 0.3, 1), surgeMacro2: ramp(BARS_8, 0.1, 0.7) }, 5: { level: ramp(BARS_8, 1.4, 2) } } },
    // All five, the macros up, the drone arpeggiated.
    { id: 'edge-everybody', name: 'Everybody', color: 'red', bars: 8, laneBars: { 4: 2 },
      sounds: { 5: { preset: 'builtin-pad-polysix', sound: { gain: 2, arpeggiator: { enabled: true, mode: 'updown', rate: '1/16', gate: 0.5, octaves: 2 } } } },
      lanes: { 1: edgeBass(), 2: edgeStabs(0.85), 3: edgePiano(0.9), 4: EDGE_NAG, 5: EDGE_DRONE },
      drums: edgeBars({ ...EDGE_GROOVE, ride: [[2, 0.35], [6, 0.35], [10, 0.35], [14, 0.35]] }),
      automation: { 1: { surgeMacro1: held(BARS_8, 0.8), surgeMacro2: held(BARS_8, 0.7) }, 2: { surgeMacro1: held(BARS_8, 0.85), surgeMacro2: ramp(BARS_8, 0.5, 0.9) }, 4: { cutoff: held(32, 4000) } } },
    // Down to the bass and the cowbell, the filter closing.
    { id: 'edge-out', name: 'Out', color: 'teal', bars: 8, lanes: { 1: [...edgeBass(6), [[0, 'E1', 16, 0.9]], []], 3: [...edgePiano(0.7).slice(0, 4), [], [], [], []] },
      drums: [EDGE_GROOVE, EDGE_GROOVE, EDGE_GROOVE, EDGE_GROOVE, { clap: EDGE_COWBELL, closedHH: EDGE_HATS }, { clap: EDGE_COWBELL }, { clap: EDGE_COWBELL }, { clap: [[0, 0.6]] }],
      automation: { 1: { surgeMacro1: ramp(BARS_8, 0.6, 0) } } },
  ],
  // 116 bars at 122 BPM, four of them in seven-eight: three minutes and fifty seconds.
  order: [
    ['edge-count', 1], ['edge-groove', 2], ['edge-stabs', 2], ['edge-piano', 2], ['edge-nag', 2], ['edge-stumble', 1],
    ['edge-break', 1], ['edge-build', 1], ['edge-everybody', 3], ['edge-out', 1],
  ],
};

export const SAMPLE_SONGS: SampleSong[] = [NIGHT_CIRCUIT, DOWNTOWN_WAH, LATE_STUDY, FRACTURE_LINE, MARKET_DAY, CATHEDRAL, LANTERNS, SILVER_SATELLITE, LONG_ASCENT, EDGE_OF_THE_ROOM, HALCYON_GATE, VELVET_FILTER, HARBOUR_STATIC, PAPER_CLICKS];
