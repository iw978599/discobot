import type { Hits, Placed, SampleSong, SongGuest, SongScene } from '../sampleSong';
import { AXIS_GUEST, axisGrit } from './axisStack';
import { RACK_GUEST, rackPatch, type RackSettings } from './discobotRack';
import { arp, at, bars, every, featured, glide, held, louder, perStep, points, ramp, rising, up, vibrato } from './helpers';

// The Sky Opens: fifteen minutes on one theme of its own. A slow rise out of dark water, a dance that climbs, a
// fall into an elegy in three and a piano alone, a storm, a bar of nothing, and then the theme that has been in D
// minor all along in D major, with an organ and a choir; it dances again, rises once more, and ends where it began.
//
// Four guests. Choir sings in the still places, in D minor and then in D. Discobot Rack plays the bass and gathers
// its flock round the strings. Logic Rhythm adds its cross-rhythms where it dances. Axis Stack has the drums
// for the storm and no longer: it takes them in Silence and gives them back in Held Breath, where there are none, so
// that no hit falls between the two; every other scene holds it muted and letting go of them.
// Every scene is a whole number of four-beat bars or eight bars of three, so the guests' beat counts, which run
// on through the song, always meet the bar line.

const STEPS = 8 * 16;
const CHORD = {
  Dm: ['D3', 'A3', 'D4', 'F4'], F: ['C3', 'A3', 'C4', 'F4'], Bb: ['D3', 'A#3', 'D4', 'F4'], FA: ['A2', 'F3', 'C4', 'F4'],
  Gm: ['D3', 'A#3', 'D4', 'G4'], Asus: ['E3', 'A3', 'D4', 'G4'], C: ['E3', 'G3', 'C4', 'E4'], Eb: ['D#3', 'A#3', 'D#4', 'G4'],
  D: ['D3', 'A3', 'D4', 'F#4'], AC: ['C#3', 'A3', 'C#4', 'E4'], Bm: ['D3', 'B3', 'D4', 'F#4'], G: ['D3', 'B3', 'D4', 'G4'],
  Em: ['E3', 'B3', 'E4', 'G4'], Fsm: ['C#3', 'A3', 'C#4', 'F#4'], A: ['E3', 'A3', 'C#4', 'E4'],
};
type Chord = keyof typeof CHORD;
const ROOT: Record<Chord, string> = {
  Dm: 'D2', F: 'F2', Bb: 'A#1', FA: 'A1', Gm: 'G1', Asus: 'A1', C: 'C2', Eb: 'D#2', D: 'D2', AC: 'C#2', Bm: 'B1', G: 'G1', Em: 'E2', Fsm: 'F#2', A: 'A1',
};
const MINOR: Chord[] = ['Dm', 'F', 'Bb', 'FA', 'Gm', 'FA', 'Bb', 'Asus'];
const MAJOR: Chord[] = ['D', 'AC', 'Bm', 'G', 'Em', 'Fsm', 'G', 'A'];
const STORM: Chord[] = ['Dm', 'Dm', 'Eb', 'Eb', 'Dm', 'Dm', 'Bb', 'Asus'];
const GRIEF: Chord[] = ['Dm', 'C', 'Bb', 'F', 'Gm', 'FA', 'Bb', 'Asus'];
const CLIMB: Chord[] = ['Asus', 'Asus', 'Bb', 'Bb', 'C', 'C', 'Asus', 'A'];

// ---------------------------------------------------------------- the theme
const THEME: Placed[][] = [
  [[0, 'A4', 6, 0.8], [6, 'D5', 6, 0.85], [12, 'E5', 4, 0.8]], [[0, 'F5', 10, 0.9], [10, 'E5', 6, 0.75]],
  [[0, 'D5', 8, 0.85], [8, 'C5', 4, 0.75], [12, 'A#4', 4, 0.75]], [[0, 'A4', 14, 0.8]],
  [[0, 'G4', 6, 0.75], [6, 'A#4', 6, 0.8], [12, 'D5', 4, 0.85]], [[0, 'C5', 8, 0.85], [8, 'A4', 8, 0.75]],
  [[0, 'A#4', 6, 0.8], [6, 'A4', 4, 0.75], [10, 'G4', 6, 0.75]], [[0, 'A4', 14, 0.8]],
];
// The same shape in D major, its last bars climbing where the others fell.
const SKY: Placed[][] = [
  [[0, 'A4', 6, 0.9], [6, 'D5', 6, 0.95], [12, 'E5', 4, 0.9]], [[0, 'F#5', 10, 1], [10, 'E5', 6, 0.85]],
  [[0, 'D5', 8, 0.95], [8, 'C#5', 4, 0.85], [12, 'B4', 4, 0.85]], [[0, 'A4', 14, 0.9]],
  [[0, 'G4', 6, 0.85], [6, 'B4', 6, 0.9], [12, 'D5', 4, 0.95]], [[0, 'C#5', 8, 0.95], [8, 'A4', 8, 0.85]],
  [[0, 'D5', 4, 0.95], [4, 'E5', 4, 0.95], [8, 'F#5', 8, 1]], [[0, 'A5', 10, 1], [10, 'F#5', 3, 0.9], [13, 'E5', 3, 0.9]],
];
// And the last time, going on up to the top.
const SUMMIT: Placed[][] = [
  ...SKY.slice(0, 4), [[0, 'B4', 6, 0.95], [6, 'D5', 6, 1], [12, 'G5', 4, 1]], [[0, 'F#5', 8, 1], [8, 'C#5', 8, 0.95]],
  [[0, 'D5', 4, 1], [4, 'G5', 4, 1], [8, 'B5', 8, 1]], [[0, 'A5', 6, 1], [6, 'C#6', 4, 1], [10, 'E6', 6, 1]],
];
// The theme remembered: a few notes of it, each left to ring.
const HALF: Placed[][] = [
  [[0, 'A4', 14, 0.5]], [[0, 'D5', 8, 0.55], [8, 'E5', 8, 0.45]], [[0, 'F5', 16, 0.55]], [],
  [[0, 'D5', 10, 0.5], [10, 'C5', 6, 0.4]], [[0, 'A4', 16, 0.45]], [[4, 'G4', 10, 0.4]], [[0, 'A4', 16, 0.4]],
];
const LAMENT: Placed[][] = [
  [[0, 'D5', 6, 0.8], [6, 'A4', 6, 0.7]], [[0, 'C5', 9, 0.8], [9, 'G4', 3, 0.6]], [[0, 'A#4', 6, 0.75], [6, 'D5', 6, 0.8]], [[0, 'C5', 4, 0.75], [4, 'A4', 8, 0.7]],
  [[0, 'A#4', 4, 0.75], [4, 'A4', 4, 0.7], [8, 'G4', 4, 0.65]], [[0, 'A4', 6, 0.7], [6, 'F4', 6, 0.65]], [[0, 'G4', 4, 0.7], [4, 'F4', 4, 0.65], [8, 'D4', 4, 0.6]], [[0, 'E4', 12, 0.65]],
];
// The same, higher, with each long note leaning on the one before it.
const LAMENT_HIGH: Placed[][] = [
  [[0, 'F5', 8, 0.85], [8, 'E5', 2, 0.7], [10, 'D5', 2, 0.7]], [[0, 'E5', 4, 0.85], [4, 'G5', 8, 0.9]], [[0, 'F5', 6, 0.85], [6, 'D5', 6, 0.8]], [[0, 'C5', 4, 0.8], [4, 'F5', 4, 0.85], [8, 'A5', 4, 0.95]],
  [[0, 'A#5', 6, 1], [6, 'A5', 2, 0.85], [8, 'G5', 4, 0.85]], [[0, 'A5', 4, 0.9], [4, 'F5', 4, 0.8], [8, 'C5', 4, 0.75]], [[0, 'D5', 6, 0.8], [6, 'F5', 6, 0.8]], [[0, 'E5', 12, 0.75]],
];

// ---------------------------------------------------------------- what goes under it
const shifted = (lane: Placed[][], semitones: number): Placed[][] => lane.map(bar => bar.map(([step, notes, ...rest]): Placed =>
  [step, Array.isArray(notes) ? notes.map(note => up(note, semitones)) : up(notes, semitones), ...rest]));
const pads = (chords: Chord[], velocity = 0.65, length = 16): Placed[][] => chords.map((chord): Placed[] => [[0, [...CHORD[chord]], length, velocity]]);
// Chords an octave up, for the arpeggiator to run through.
const high = (chords: Chord[], velocity = 0.7): Placed[][] => chords.map((chord): Placed[] => [[0, CHORD[chord].slice(1).map(note => up(note, 12)), 16, velocity]]);
// The piano: a low note, then the chord broken over it, in four or in three.
const broken = (chords: Chord[], per: number, velocity = 0.5): Placed[][] => chords.map((chord): Placed[] => {
  const [a, b, c, d] = CHORD[chord], low = [up(ROOT[chord], 12), a].filter((note, index, all) => all.indexOf(note) === index);
  return per === 12
    ? [[0, low, 12, velocity], [2, b, 4, velocity * 0.7], [4, c, 4, velocity * 0.75], [6, d, 6, velocity * 0.85], [8, c, 4, velocity * 0.65], [10, b, 2, velocity * 0.6]]
    : [[0, low, 16, velocity], [4, b, 6, velocity * 0.7], [6, c, 6, velocity * 0.75], [8, d, 8, velocity * 0.9], [12, c, 4, velocity * 0.65]];
});
const slow = (chords: Chord[]): Placed[][] => chords.map((chord): Placed[] => [[0, ROOT[chord], 14, 0.8]]);
const pulse = (chords: Chord[]): Placed[][] => chords.map((chord): Placed[] => [0, 3, 6, 8, 11, 14].map((step): Placed => [step, ROOT[chord], 2, step % 8 === 0 ? 0.9 : 0.65]));
// Between the kicks, jumping an octave on the way into each beat.
const roll = (chords: Chord[]): Placed[][] => chords.map((chord): Placed[] =>
  [2, 3, 6, 7, 10, 11, 14, 15].map((step): Placed => [step, step % 4 === 3 ? up(ROOT[chord], 12) : ROOT[chord], 1, step % 4 === 2 ? 0.95 : 0.7]));
const gallop = (chords: Chord[]): Placed[][] => chords.map((chord, bar): Placed[] => bars(16, step => step).filter(step => step % 4 !== 1).map((step): Placed =>
  [step, step === 14 ? up(ROOT[chord], 12) : step % 8 === 6 ? up(ROOT[chord], 7) : ROOT[chord], 1, step % 4 === 0 ? 1 : 0.7, bar % 4 === 3 && step === 15 ? { ratchet: 3 } : {}]));
const stabs = (chords: Chord[], velocity = 0.75): Placed[][] => chords.map((chord): Placed[] => {
  const notes = CHORD[chord].slice(1);
  return [[2, notes, 1, velocity], [5, notes, 1, velocity * 0.7], [10, notes, 2, velocity], [13, notes, 1, velocity * 0.6]];
});
const harp = (chords: Chord[], velocity = 0.6): Placed[][] => chords.map((chord): Placed[] => {
  const tones = [...CHORD[chord].slice(1), ...CHORD[chord].slice(1).map(note => up(note, 12)), up(CHORD[chord][1], 24)];
  return [0, 1, 2, 3, 4, 5, 6, 5].map((index, eighth): Placed => [eighth * 2, tones[index], 2, velocity * (eighth === 0 ? 1 : 0.75)]);
});
const WIND: Placed[][] = bars(8, (bar): Placed[] => (bar % 2 === 0 ? [[0, bar % 4 ? 'A3' : 'D4', 16, 0.5]] : []));
const none = (count: number): Hits[] => bars(count, (): Hits => ({}));

// ---------------------------------------------------------------- the drums
const SHAKE = bars(16, (step): [number, number] => [step, step % 4 === 0 ? 0.45 : step % 2 ? 0.18 : 0.28]);
const HATS = bars(16, (step): [number, number] => [step, step % 4 === 2 ? 0.45 : step % 2 ? 0.18 : 0.3]);
const FOUR = at(0.95, 0, 4, 8, 12);
const FLOW: Hits = { kick: at(0.85, 0, 4, 8, 12), extra1: SHAKE, closedHH: at(0.35, 2, 6, 10, 14), extra2: [[3, 0.5], [6, 0.6], [11, 0.5], [14, 0.65, 1, 0.7]] };
const DANCE: Hits = { kick: FOUR, clap: at(0.85, 4, 12), closedHH: HATS, openHH: at(0.55, 2, 6, 10, 14), extra1: SHAKE, extra2: FLOW.extra2 };
const JOY: Hits = { ...DANCE, extra3: [[4, 0.7], [12, 0.7], [2, 0.3], [6, 0.35], [10, 0.3], [14, 0.4]], snare: at(0.5, 4, 12) };
const FILL: Hits = { snare: rising(0.5, 1, [8, 10, 12, 13, 14, 15]), snare2: [[11, 0.7], [13, 0.8]], ride: [[9, 0.6], [12, 0.8]], openHH: [] };
const eight = (beat: Hits): Hits[] => bars(8, (bar): Hits => (
  bar === 0 ? { ...beat, crash: at(0.7, 0) } : bar === 7 ? { ...beat, ...FILL } : bar === 3 ? { ...beat, snare: [...(beat.snare ?? []), [15, 0.5, 2]] } : beat));
// A roll that doubles as it climbs: quarters, eighths, sixteenths, then repeats.
const climb = (kicks: boolean): Hits[] => bars(8, (bar): Hits => {
  const gap = bar < 2 ? 4 : bar < 4 ? 2 : 1, strength = 0.25 + bar * 0.09;
  return {
    ...(kicks && bar < 7 ? { kick: FOUR } : {}), extra1: SHAKE,
    snare: bars(16 / gap, (index): [number, number, number] => [index * gap, Math.min(1, Number((strength + index * gap * 0.006).toFixed(3))), bar === 7 ? (index < 8 ? 2 : 4) : bar === 6 ? 2 : 1]),
  };
});
const THUNDER: Hits[] = bars(8, (bar): Hits => ({
  kick: [[0, 1], [bar % 2 ? 3 : 6, 0.85], [10, 0.95], ...(bar % 4 === 3 ? [[13, 0.8, 2] as [number, number, number]] : [])],
  snare: [[4, 1], [7, 0.35, 1, 0.7], [9, 0.4, 1, 0.8], [12, 1], ...(bar % 2 ? [[15, 0.6, 3] as [number, number, number]] : [])],
  closedHH: bars(16, (step): [number, number, number] => [step, step % 2 ? 0.25 : 0.4, (step + bar * 3) % 11 === 0 ? 3 : 1]),
  snare2: bar % 2 ? [[11, 0.7], [14, 0.8]] : [[2, 0.6]], ride: bar % 4 === 3 ? [[8, 0.7], [9, 0.7], [13, 0.8]] : [], ...(bar % 4 === 0 ? { crash: at(0.7, 0) } : {}),
}));
const BIG: Hits[] = bars(8, (bar): Hits => ({
  kick: [[0, 1], [7, 0.6], [10, 0.85]], snare: [[4, 1], [12, 1]], clap: at(0.7, 4, 12), closedHH: at(0.3, 0, 2, 4, 6, 8, 10, 12, 14), extra3: at(0.4, 2, 6, 10, 14),
  ...(bar % 2 === 0 ? { crash: at(bar ? 0.5 : 0.9, 0) } : {}), ...(bar % 4 === 3 ? { snare2: [[13, 0.9], [15, 0.9]], ride: [[10, 0.8], [11, 0.8], [12, 0.9]] } : {}),
}));
const CRUMBLE: Hits[] = bars(8, (bar): Hits => (
  bar < 2 ? DANCE : bar < 4 ? { kick: at(0.8, 0, 8), snare: [[4, 0.7], [12, 0.6, 3]], closedHH: at(0.3, 2, 6, 10, 14) }
    : bar < 6 ? { kick: at(0.6, 0), snare: [[12, 0.5, 4, 0.8]], snare2: at(0.5, 10) } : bar < 7 ? { kick: at(0.4, 0) } : {}));

// ---------------------------------------------------------------- the guests
const CHOIR: SongGuest = { id: 'c0000000-0000-4000-8000-000000000001', url: featured('Choir'), name: 'Choir', sends: { reverb: 0.35, auxB: 0.3 } };
const LOGIC: SongGuest = { id: 'c0000000-0000-4000-8000-000000000002', url: featured('Logic Rhythm'), name: 'Logic Rhythm', sends: { reverb: 0.25, auxA: 0.15 } };
const sings = (volume: number, controls: Record<string, string | number | boolean>) => ({ [CHOIR.id]: { volume, state: { controls: {
  keySelect: '2', modeSelect: 'minor', phraseStyle: 'chorale', phraseMeter: '4/4', contourShape: 'arch', halfTime: true, restOption: true, arrOn: false, reverbType: 'cathedral', reverbMix: 40, ...controls,
} } } });
// Logic Rhythm's rack in its own shape: six clocks, and tracks that play where two of them meet through a gate. Its
// kick, snare and clap stay out, since Discobot's are playing.
const clock = (division: number, offset = 0) => ({ division, offset, lfo: false });
const track = (id: string, name: string, voice: string, clockA: number, clockB: number, gate: 'AND' | 'OR' | 'XOR', vol: number, mute = false) => ({
  id, name, clockA, clockB, gate, vol, mute, solo: false, velocity: 1, velocityLfo: false, velocityLfoAmt: 0, swingAmt: 0, swingLfo: false, swingLfoAmt: 0, accent: false, nudge: 0, voice,
});
const CLOCKS = [clock(1), clock(4, 2), clock(3), clock(5), clock(6), clock(8, 4)];
// How loud its hat, open hat, tom and rim are, and the clocks the hat, the tom and the rim are made from.
const ticks = (volume: number, [hat, open, tom, rim]: number[], [a, b, c, d, e, f]: number[]) => ({ [LOGIC.id]: { volume, state: {
  clocks: CLOCKS, steps: 16, bpm: 120, swingPct: 0, lfoEnabled: false, lfoPeriod: 45, lfoDepth: 0.4,
  tracks: [
    track('kick', 'KICK', 'kick', 0, 0, 'AND', 0.9, true), track('snare', 'SNARE', 'snare', 0, 0, 'AND', 0.5, true), track('clap', 'CLAP', 'clap', 0, 0, 'AND', 0.5, true),
    track('chat', 'CL HAT', 'chatClosed', a, b, 'XOR', hat), track('ohat', 'OP HAT', 'chatOpen', 1, 0, 'AND', open),
    track('tom', 'TOM', 'tom', c, d, 'XOR', tom), track('rim', 'RIM', 'rim', e, f, 'OR', rim),
  ],
} } });
const MINOR_BELLS = [14, 21, 17, 9, 12, 21, 19, 14], MAJOR_BELLS = [14, 21, 18, 9, 16, 21, 23, 14];
const REST: RackSettings = {
  cutoff: 140, peak: 0.35, amount: 0.35, sweep: 0.15, drive: 0.1, bass: 0.26, fall: 180, flock: 0.4, follow: 0.2, spread: 0.6,
  bells: 0, hits: 3, turn: 0, bright: 0.2, repeats: 0.55, notes: MINOR_BELLS,
};
// The bells' echo is three sixteenths at the scene's tempo.
const rack = (tempo: number, set: Partial<RackSettings>, volume = 0.34) =>
  ({ [RACK_GUEST.id]: { volume, state: rackPatch({ ...REST, echo: Math.round(45000 / tempo), ...set }, 'The Sky Opens', 124) } });
// The drums through the pad are to be as loud as they went in. Its drive, up the pad, is very steep: 0.02 of the way
// up already lifts what is quiet five times over, so it stays at the bottom and the
// crusher along the pad does all of it (the owner heard the first setting as aggressive and really loud: 15 dB up).
const axis = (state: unknown, volume = 1) => ({ [AXIS_GUEST.id]: { volume, state } });
// Its own sample, which plays only while its pad is touched: the drums are let go, and nothing is heard.
const LET_GO = { ...axisGrit(0, 0), source: { mode: 'sample', id: null, name: null }, gate: 'touch' };

// ---------------------------------------------------------------- the scenes
const felt = { preset: 'builtin-keys-felt', sound: { gain: 2.6 } }, grand = { preset: 'builtin-keys-steinway-grand', sound: { gain: 2.4 } };
const wind = { preset: 'builtin-fx-wind', sound: { gain: 0.5 } }, organ = { preset: 'builtin-keys-pipe-organ', sound: { gain: 1.7 } };
const voices = { preset: 'builtin-pad-m1-voices', sound: { gain: 1 } }, strings = { preset: 'builtin-pad-strings', sound: { gain: 1.1 } };
const soft = { preset: 'builtin-lead-soft', sound: { gain: 1.9, ...glide(0.06), ...vibrato(0.14, 5) } };
const supersaw = { preset: 'builtin-lead-supersaw', sound: { gain: 1 } };

const SCENES: SongScene[] = [
  // ---- rising
  { id: 'sky-water', name: 'Dark Water', color: 'blue', bars: 8, tempo: 60, sounds: { 5: wind },
    lanes: { 3: pads(['Dm', 'Dm', 'Bb', 'Bb', 'Gm', 'Gm', 'Asus', 'Asus'], 0.5), 5: WIND }, drums: bars(8, (bar): Hits => (bar < 4 ? {} : { kick: [[0, 0.5], [3, 0.3]] })),
    guests: { ...sings(0.3, { voices: 2, vowelOpen: 30, attack: 250, release: 450, filterCutoff: 700 }), ...rack(60, { follow: 0.05, spread: 0.9, flock: 0.5 }) },
    automation: { 3: { level: ramp(STEPS, 0.2, 1.1) } }, drumAutomation: { kick: { tone: ramp(STEPS, 0.1, 0.3) } } },
  { id: 'sky-first', name: 'First Light', color: 'violet', bars: 8, tempo: 60, sounds: { 2: felt },
    lanes: { 2: HALF, 3: pads(MINOR, 0.45), 5: [[], [], [], [], ...harp(MINOR, 0.4).slice(4)] }, drums: none(8),
    guests: sings(0.32, { voices: 4, vowelOpen: 50, attack: 180, release: 400, filterCutoff: 1100, contourShape: 'rising' }), automation: { 3: { level: ramp(STEPS, 0.5, 1.1) } } },
  { id: 'sky-breath', name: 'Breath', color: 'pink', bars: 8, tempo: 60, tempoTo: 96, sounds: { 2: felt, 4: soft },
    lanes: { 2: broken(MINOR, 16, 0.6), 3: pads(MINOR), 4: louder(THEME, 0.75), 5: harp(MINOR, 0.5) }, drums: bars(8, (bar): Hits => (bar < 4 ? {} : { kick: at(0.4 + bar * 0.05, 0, 8), extra1: SHAKE })),
    automation: { 3: { level: ramp(STEPS, 0.4, 1) } }, drumAutomation: { extra1: { volume: ramp(STEPS, 0.02, 0.35) } },
    fx: { 'reverb.mix': points(STEPS, { 0: 0.45, 127: 0.28 }) }, fxRamps: ['reverb.mix'] },

  // ---- dancing
  { id: 'sky-pulse', name: 'Pulse', color: 'teal', bars: 8, tempo: 112, lanes: { 1: pulse(MINOR), 3: pads(MINOR, 0.5) }, drums: every(8, { kick: at(0.7, 0, 8), extra1: SHAKE }),
    guests: rack(112, { cutoff: 130, peak: 0.45, flock: 0.25, bells: 0.25 }), automation: { 3: { level: held(STEPS, 0.5) } } },
  { id: 'sky-current', name: 'Current', color: 'green', bars: 8, tempo: 112, lanes: { 1: pulse(MINOR), 2: high(MINOR, 0.6), 3: pads(MINOR, 0.5), 5: harp(MINOR, 0.45) },
    drums: bars(8, (bar): Hits => (bar === 7 ? { ...FLOW, snare2: [[11, 0.6], [14, 0.7]] } : bar === 0 ? { ...FLOW, crash: at(0.5, 0) } : FLOW)),
    guests: rack(112, { cutoff: 220, peak: 0.5, amount: 0.45, sweep: 0.3, flock: 0.2, bells: 0.35, hits: 5, turn: 2 }), automation: { 2: { cutoff: ramp(STEPS, 500, 3200) } } },
  { id: 'sky-lift', name: 'Lift', color: 'pink', bars: 8, tempo: 112, tempoTo: 124, sounds: { 4: soft },
    lanes: { 1: pulse(MINOR), 2: high(MINOR, 0.7), 3: pads(MINOR, 0.6), 4: shifted(louder(THEME, 0.7), 12) }, drums: climb(true),
    guests: rack(118, { cutoff: 400, peak: 0.55, amount: 0.5, sweep: 0.4, drive: 0.2, flock: 0.3, follow: 0.5, bells: 0.3, hits: 7 }),
    automation: { 2: { cutoff: ramp(STEPS, 1500, 8000) }, 3: { level: ramp(STEPS, 0.5, 1) } }, drumAutomation: { snare: { tune: ramp(STEPS, -0.5, 0.6) } },
    fx: { 'eq.low': points(STEPS, { 0: 0, 64: 0, 127: -10 }), 'delay.feedback': points(STEPS, { 0: 0.4, 127: 0.75 }) }, fxRamps: ['eq.low', 'delay.feedback'] },
  { id: 'sky-dance', name: 'Dance', color: 'green', bars: 8, tempo: 124, sounds: { 5: { preset: 'builtin-keys-jupiter', sound: { gain: 0.8 } } },
    lanes: { 1: roll(MINOR), 2: high(MINOR, 0.6), 3: pads(MINOR, 0.5), 4: THEME, 5: stabs(MINOR) }, drums: eight(DANCE),
    guests: { ...rack(124, { cutoff: 260, peak: 0.5, amount: 0.5, sweep: 0.3, drive: 0.2, flock: 0.12, bells: 0.25, hits: 5 }), ...ticks(0.35, [0.3, 0, 0.45, 0.25], [2, 3, 2, 4, 3, 4]) },
    fx: { 'eq.low': held(STEPS, 0), 'delay.feedback': held(STEPS, 0.4) }, drumAutomation: { openHH: { pan: perStep(8, 16, (bar, step) => (step % 4 === 2 ? (bar % 2 ? 0.35 : -0.35) : null)) } } },
  { id: 'sky-higher', name: 'Higher', color: 'red', bars: 8, tempo: 124, sounds: { 5: supersaw },
    lanes: { 1: roll(MINOR), 2: high(MINOR, 0.75), 3: pads(MINOR, 0.6), 4: shifted(THEME, 12), 5: THEME }, drums: eight(JOY),
    guests: { ...rack(124, { cutoff: 480, peak: 0.6, amount: 0.6, sweep: 0.4, drive: 0.35, fall: 260, flock: 0.12, bells: 0.3, hits: 7, bright: 0.4 }), ...ticks(0.4, [0.35, 0.3, 0.5, 0.3], [0, 2, 3, 4, 2, 5]) },
    automation: { 2: { cutoff: held(STEPS, 7000) } }, drumAutomation: { closedHH: { tone: ramp(STEPS, 0.4, 0.95) } } },

  // ---- falling
  { id: 'sky-falling', name: 'Falling', color: 'violet', bars: 8, tempo: 124, tempoTo: 66,
    lanes: { 1: pulse(MINOR).map((bar, index) => (index < 5 ? bar : [])), 2: high(MINOR, 0.6), 3: pads(MINOR), 4: louder(THEME, 0.7) }, drums: CRUMBLE,
    guests: rack(90, { cutoff: 200, peak: 0.3, amount: 0.3, flock: 0.3, follow: 0, spread: 1, bells: 0.3, hits: 2, repeats: 0.7 }),
    automation: { 2: { cutoff: ramp(STEPS, 6000, 250) }, 4: { auxBSend: held(STEPS, 0.8), level: ramp(STEPS, 1.3, 0.4) } },
    drumAutomation: { snare: { tune: ramp(STEPS, 0, -0.9) }, snare2: { tune: ramp(STEPS, 0, -0.8) } }, fx: { 'reverb.mix': points(STEPS, { 0: 0.28, 127: 0.5 }) }, fxRamps: ['reverb.mix'] },
  { id: 'sky-elegy', name: 'Elegy', color: 'blue', signature: '3/4', bars: 8, tempo: 66, sounds: { 2: grand, 4: soft }, lanes: { 2: broken(GRIEF, 12, 0.55), 4: LAMENT }, drums: none(8),
    automation: { 4: { auxBSend: held(96, 0.45) } } },
  { id: 'sky-tears', name: 'What Was Lost', color: 'violet', signature: '3/4', bars: 8, tempo: 66, sounds: { 2: grand, 4: soft },
    lanes: { 2: broken(GRIEF, 12, 0.65), 3: pads(GRIEF, 0.6, 12), 4: LAMENT_HIGH, 5: GRIEF.map((chord): Placed[] => [[0, CHORD[chord][1], 6, 0.5], [6, up(CHORD[chord][1], 12), 6, 0.4]]) }, drums: none(8),
    guests: sings(0.38, { voices: 5, phraseMeter: '3/4', vowelOpen: 80, attack: 150, release: 450, filterCutoff: 1800, contourShape: 'falling' }),
    automation: { 3: { level: ramp(96, 0.4, 1.4) }, 4: { auxBSend: held(96, 0.6) } } },
  // One hand, the theme's own notes, and a long room. Axis Stack takes the drums here, where there are none.
  { id: 'sky-silence', name: 'Silence', color: 'blue', bars: 8, tempo: 60, sounds: { 2: felt, 5: wind }, lanes: { 2: louder(HALF, 0.8), 5: louder(WIND, 0.7) }, drums: none(8),
    guests: axis(axisGrit(0.02, 0)), fx: { 'reverb.mix': held(STEPS, 0.5) } },

  // ---- the storm
  { id: 'sky-gathering', name: 'Gathering', color: 'pink', bars: 8, tempo: 84, tempoTo: 132, lanes: { 1: pulse(STORM), 2: high(STORM, 0.6), 3: pads(STORM, 0.7) },
    drums: climb(false).map((bar, index): Hits => ({ ...bar, kick: index < 4 ? [[0, 0.8], [3, 0.5]] : at(0.9, 0, 4, 8, 12) })),
    guests: { ...axis(axisGrit(0.15, 0)), ...rack(108, { cutoff: 180, peak: 0.6, amount: 0.4, sweep: 0.4, drive: 0.3, flock: 0.35, follow: 0, spread: 1, bells: 0.2, hits: 9 }) },
    automation: { 2: { cutoff: ramp(STEPS, 300, 5000) }, 3: { level: ramp(STEPS, 0.3, 1) } }, fx: { 'reverb.mix': points(STEPS, { 0: 0.45, 127: 0.25 }) }, fxRamps: ['reverb.mix'] },
  { id: 'sky-storm', name: 'Storm', color: 'red', bars: 8, tempo: 132,
    sounds: { 4: { preset: 'builtin-lead-ms', sound: { gain: 1.3, ...glide(0.05) } }, 5: { preset: 'builtin-keys-ob', sound: { gain: 0.8, inserts: { drive: 0.3 } } } },
    lanes: { 1: gallop(STORM), 2: high(STORM, 0.6), 3: pads(STORM, 0.5), 5: stabs(STORM, 0.8),
      4: bars(8, (bar): Placed[] => (bar % 2 ? [[0, 'D5', 2, 0.9], [2, 'D#5', 2, 0.85], [4, 'D5', 8, 0.9, { slide: true }]] : [[0, 'A4', 6, 0.9], [6, 'D5', 6, 0.9], [12, 'D#5', 4, 0.9]])) }, drums: THUNDER,
    guests: { ...axis(axisGrit(0, 0, { len: 4, pts: [[0, 0.1, 0], [1.5, 0.25, 0], [2, 0.12, 0], [3.5, 0.35, 0], [3.95, 0.1, 0]] })),
      ...rack(132, { cutoff: 520, peak: 0.65, amount: 0.65, sweep: 0.45, drive: 0.6, bass: 0.28, fall: 220, flock: 0.1, bells: 0.2, hits: 11, bright: 0.6 }) },
    drumAutomation: { snare: { tune: perStep(8, 16, (bar, step) => (step === 15 || step === 9 ? Number((((bar * 5 + step) % 7) * 0.2 - 0.6).toFixed(1)) || 0 : null)) } } },
  { id: 'sky-eye', name: 'The Eye', color: 'teal', bars: 8, tempo: 132, sounds: { 3: voices, 4: soft }, lanes: { 1: slow(MINOR), 3: pads(MINOR, 0.7), 4: louder(THEME, 0.8) },
    drums: bars(8, (bar): Hits => ({ kick: at(0.9, 0), snare: at(0.8, 8), extra1: SHAKE, ...(bar % 4 === 3 ? { snare2: [[12, 0.7], [14, 0.8]] } : {}) })),
    guests: { ...axis(axisGrit(0.1, 0)), ...sings(0.35, { voices: 6, vowelOpen: 60, attack: 120, filterCutoff: 1500, contourShape: 'wave' }),
      ...rack(132, { cutoff: 150, peak: 0.4, flock: 0.3, follow: 0.1, bells: 0.3, repeats: 0.7 }) } },
  { id: 'sky-breaks', name: 'It Breaks', color: 'red', bars: 8, tempo: 132,
    sounds: { 4: { preset: 'builtin-lead-odyssey', sound: { gain: 1.6, ...glide(0.06) } }, 5: { preset: 'builtin-keys-ob', sound: { gain: 0.8, inserts: { drive: 0.4 } } } },
    lanes: { 1: gallop(MINOR), 2: high(MINOR, 0.75), 3: pads(MINOR, 0.6), 4: THEME, 5: stabs(MINOR, 0.9) }, drums: THUNDER.map((bar): Hits => ({ ...bar, clap: at(0.7, 4, 12), openHH: at(0.4, 2, 10) })),
    guests: { ...axis(axisGrit(0, 0, { len: 2, pts: [[0, 0.15, 0], [0.74, 0.15, 0], [0.75, 0.4, 0], [1, 0.2, 0], [1.5, 0.42, 0], [1.95, 0.15, 0]] })),
      ...rack(132, { cutoff: 800, peak: 0.7, amount: 0.7, sweep: 0.5, drive: 0.8, bass: 0.28, fall: 300, flock: 0.1, bells: 0.25, hits: 13, bright: 0.7 }) },
    automation: { 2: { cutoff: held(STEPS, 6000) } }, fx: { 'phaser.mix': points(STEPS, { 0: 0, 64: 0.5, 127: 0.1 }) }, fxRamps: ['phaser.mix'] },
  // A climb on one held note, everything rising at once.
  { id: 'sky-stairs', name: 'Stairs', color: 'pink', bars: 8, tempo: 132,
    lanes: { 1: bars(8, (bar): Placed[] => [0, 3, 6, 8, 11, 14].map((step): Placed => [step, bar < 4 ? 'A1' : 'A2', 2, step % 8 === 0 ? 0.9 : 0.65])), 2: high(CLIMB, 0.75), 3: pads(CLIMB, 0.7),
      4: bars(8, (bar): Placed[] => [[0, ['A4', 'D5', 'D5', 'F5', 'E5', 'G5', 'G5', 'A5'][bar], 8, 0.8], [8, ['D5', 'E5', 'F5', 'A#5', 'G5', 'C6', 'A5', 'C#6'][bar], 8, 0.85]]) }, drums: climb(true),
    guests: { ...axis(axisGrit(0.06, 0)), ...rack(132, { cutoff: 600, peak: 0.6, amount: 0.6, sweep: 0.5, drive: 0.4, flock: 0.35, follow: 0.6, bells: 0.3, hits: 15 }) },
    automation: { 2: { cutoff: ramp(STEPS, 600, 10000) }, 3: { level: ramp(STEPS, 0.4, 1.1) }, 4: { auxBSend: ramp(STEPS, 0.1, 0.9) } }, drumAutomation: { snare: { tune: ramp(STEPS, -0.6, 0.8) } },
    fx: { 'eq.low': points(STEPS, { 0: 0, 127: -12 }), 'phaser.mix': held(STEPS, 0), 'reverb.mix': points(STEPS, { 0: 0.25, 127: 0.55 }) }, fxRamps: ['eq.low', 'reverb.mix'] },
  // One bar of nothing but what is still ringing. Axis Stack gives the drums back.
  { id: 'sky-held', name: 'Held Breath', color: 'blue', bars: 1, tempo: 84, sounds: { 2: felt }, lanes: { 2: [[[8, 'A4', 6, 0.45]]] }, drums: none(1), fx: { 'eq.low': held(16, 0), 'reverb.mix': held(16, 0.4) } },

  // ---- the sky
  { id: 'sky-opens', name: 'The Sky Opens', color: 'teal', bars: 8, tempo: 84, sounds: { 3: organ, 5: strings },
    lanes: { 1: slow(MAJOR), 2: high(MAJOR, 0.55), 3: pads(MAJOR, 0.85), 4: SKY, 5: shifted(pads(MAJOR, 0.7), 12) }, drums: BIG,
    guests: { ...sings(0.5, { modeSelect: 'major', voices: 6, vowelOpen: 100, attack: 60, release: 400, filterCutoff: 4000, contourShape: 'rising', halfTime: false }),
      ...rack(84, { cutoff: 300, peak: 0.2, amount: 0.3, fall: 900, flock: 0.35, follow: 0.6, spread: 0.3, bells: 0.4, hits: 5, notes: MAJOR_BELLS }) },
    automation: { 4: { auxBSend: held(STEPS, 0.5) } }, drumAutomation: { snare: { reverbSend: held(STEPS, 1) } } },
  { id: 'sky-wings', name: 'Wings', color: 'green', bars: 8, tempo: 84, tempoTo: 126, lanes: { 1: pulse(MAJOR), 2: high(MAJOR, 0.65), 3: pads(MAJOR, 0.6), 5: harp(MAJOR, 0.6) },
    drums: climb(true).map((bar, index): Hits => (index < 4 ? { ...bar, snare: [] } : bar)), automation: { 2: { cutoff: ramp(STEPS, 700, 7000) } },
    guests: rack(105, { cutoff: 240, peak: 0.4, amount: 0.45, sweep: 0.3, flock: 0.25, follow: 0.4, bells: 0.4, hits: 7, notes: MAJOR_BELLS }) },
  { id: 'sky-joy', name: 'Joy', color: 'green', bars: 8, tempo: 126, sounds: { 5: { preset: 'builtin-keys-m1-piano', sound: { gain: 1.3 } } },
    lanes: { 1: roll(MAJOR), 2: high(MAJOR, 0.6), 3: pads(MAJOR, 0.5), 4: SKY, 5: stabs(MAJOR, 0.85) }, drums: eight(JOY),
    guests: { ...rack(126, { cutoff: 380, peak: 0.45, amount: 0.55, sweep: 0.3, drive: 0.2, flock: 0.12, bells: 0.35, hits: 5, turn: 1, notes: MAJOR_BELLS }), ...ticks(0.35, [0.3, 0.3, 0.45, 0.3], [2, 4, 3, 5, 2, 3]) },
    drumAutomation: { extra2: { tune: perStep(8, 16, (bar, step) => ([3, 6, 11, 14].includes(step) ? [0, 0.3, -0.2, 0.4][bar % 4] : null)) } } },
  { id: 'sky-all', name: 'Everyone', color: 'red', bars: 8, tempo: 126, sounds: { 5: supersaw },
    lanes: { 1: roll(MAJOR), 2: high(MAJOR, 0.75), 3: pads(MAJOR, 0.65), 4: SKY, 5: shifted(SKY, -12) }, drums: eight(JOY).map((bar, index): Hits => (index === 4 ? { ...bar, crash: at(0.6, 0) } : bar)),
    guests: { ...rack(126, { cutoff: 650, peak: 0.55, amount: 0.6, sweep: 0.4, drive: 0.35, fall: 260, flock: 0.15, bells: 0.4, hits: 9, bright: 0.45, notes: MAJOR_BELLS }),
      ...ticks(0.4, [0.4, 0.35, 0.5, 0.3], [0, 3, 2, 5, 4, 5]), ...sings(0.35, { modeSelect: 'major', voices: 4, vowelOpen: 90, filterCutoff: 3000, halfTime: false }) },
    automation: { 2: { cutoff: held(STEPS, 8000) } }, fx: { 'eq.high': held(STEPS, 2) } },
  { id: 'sky-summit', name: 'Summit', color: 'teal', bars: 8, tempo: 84, sounds: { 3: organ, 5: strings },
    lanes: { 1: slow(MAJOR), 2: high(MAJOR, 0.65), 3: pads(MAJOR, 0.95), 4: SUMMIT, 5: shifted(SUMMIT, -12) },
    drums: BIG.map((bar, index): Hits => (index === 7 ? { ...bar, snare: rising(0.6, 1, [4, 6, 8, 10, 12, 13, 14, 15]) } : bar)),
    guests: { ...sings(0.55, { modeSelect: 'major', voices: 6, vowelOpen: 100, attack: 40, release: 500, filterCutoff: 5500, halfTime: false, pitchRange: 2 }),
      ...rack(84, { cutoff: 420, peak: 0.25, amount: 0.35, fall: 1100, drive: 0.2, flock: 0.45, follow: 0.8, spread: 0.2, bells: 0.5, hits: 7, notes: MAJOR_BELLS }) },
    automation: { 4: { auxBSend: held(STEPS, 0.6) } }, fx: { 'eq.high': held(STEPS, 0), 'reverb.mix': held(STEPS, 0.45) } },

  // ---- and down again
  { id: 'sky-afterglow', name: 'Afterglow', color: 'violet', bars: 8, tempo: 72, tempoTo: 56, sounds: { 2: felt, 4: soft },
    lanes: { 2: broken(MAJOR, 16, 0.5), 3: pads(MAJOR, 0.45), 5: [[], [], [], [], ...harp(MAJOR, 0.35).slice(4)],
      4: louder(SKY, 0.6).map((bar, index): Placed[] => (index < 6 ? bar : index === 6 ? [[0, 'D5', 8, 0.5], [8, 'B4', 8, 0.45]] : [[0, 'A4', 16, 0.45]])) }, drums: none(8),
    guests: { ...sings(0.28, { modeSelect: 'major', voices: 2, vowelOpen: 40, attack: 250, release: 480, filterCutoff: 900, contourShape: 'falling' }),
      ...rack(64, { flock: 0.35, follow: 0.1, spread: 0.7, bells: 0.2, hits: 2, repeats: 0.7, notes: MAJOR_BELLS }) },
    automation: { 3: { level: ramp(STEPS, 1, 0.25) } } },
  { id: 'sky-last', name: 'Last Light', color: 'blue', bars: 2, tempo: 56, sounds: { 2: felt }, drums: none(2),
    lanes: { 2: [[[0, ['D3', 'A3'], 16, 0.45], [4, 'A4', 6, 0.4], [10, 'D5', 6, 0.4]], [[0, ['D2', 'D3', 'F#4'], 16, 0.4]]], 3: [[[0, ['D3', 'A3'], 16, 0.3]], []] } },
];

export const SKY_OPENS: SampleSong = {
  id: 'the-sky-opens', name: 'The Sky Opens', genre: 'Epic, 15 minutes',
  hint: 'Fifteen minutes on one theme with four guest instruments: a slow rise from dark water at 60 BPM, a dance at 124 over a modular bass, a fall into an elegy in 3/4 and then a piano alone, a storm at 132 with the drums broken by an effects pad, one bar of silence, and the theme at last in D major with a pipe organ and a choir; it dances again, reaches the summit and goes quiet. Choir sings, Discobot Rack plays the bass, Logic Rhythm crosses the beat and Axis Stack has the drums for the storm. Four guests ask a lot of a computer, and more of a phone. It is too long to export as audio (to keep it, play it and use Record Session)',
  tempo: 124, kit: 'tr-909', drumVolume: 0.42, level: 0.42, guests: [CHOIR, RACK_GUEST, LOGIC, AXIS_GUEST],
  lanes: [
    // Its own sound is heard only where the rack's site has not been allowed.
    { preset: 'builtin-bass-pro', name: 'Deep Bass', sound: { gain: 2, duck: 0.45, fxSends: { reverb: 0.05 } } },
    { preset: 'builtin-pluck', name: 'Keys', sound: { gain: 2, ...arp('updown', '1/16', 0.5, 2), pan: -0.2, duck: 0.3, fxSends: { delay: 0.3, reverb: 0.35, auxA: 0.15 } } },
    { preset: 'builtin-pad-strings', name: 'Strings', sound: { duck: 0.3, fxSends: { reverb: 0.4, chorus: 0.25 } } },
    { preset: 'builtin-lead-cs80', name: 'The Theme', sound: { gain: 1.5, ...glide(0.06), ...vibrato(0.12, 5.2), pan: 0.05, duck: 0.1, fxSends: { delay: 0.25, reverb: 0.4, auxB: 0.25 } } },
    { preset: 'builtin-pluck-harp', name: 'Harp and Others', sound: { gain: 2.6, pan: 0.3, duck: 0.25, fxSends: { delay: 0.2, reverb: 0.45 } } },
  ],
  rows: { extra1: { percType: 'shaker', volume: 0.35, pan: 0.3 }, extra2: { percType: 'conga', volume: 0.5, pan: -0.35 }, extra3: { percType: 'tambourine', volume: 0.4, pan: 0.2 } },
  drums: { kick: { reverbSend: 0 }, snare: { reverbSend: 0.6 }, clap: { reverbSend: 0.5 }, snare2: { pan: -0.4, reverbSend: 0.8 }, ride: { pan: 0.4, reverbSend: 0.8 } },
  drumSends: { reverb: 0.25, delay: 0.04 },
  effects: {
    delay: { enabled: true, feedback: 0.4, mix: 0.22, sync: '1/8d' },
    reverb: { enabled: true, kind: 'hall', decay: 5, mix: 0.3, preDelay: 0.03, damping: 0.4 },
    chorus: { enabled: true, mix: 0.3, depth: 0.5, rate: 0.35 }, phaser: { enabled: true, rate: 0.15, depth: 0.8, feedback: 0.5, mix: 0 },
    aux: [{ kind: 'echo', level: 0.4, main: 0.363, shape: 0.5, sync: '1/8d' }, { kind: 'hall', level: 0.6, main: 7, shape: 0.35 }],
  },
  scenes: SCENES.map(scene => ({
    ...scene, guests: { [AXIS_GUEST.id]: { muted: true, state: LET_GO }, ...scene.guests },
    // A lane that rests is one empty bar, not eight: the song is large enough.
    laneBars: Object.fromEntries([1, 2, 3, 4, 5].filter(lane => !scene.lanes[lane]).map(lane => [lane, 1])),
  })),
  // Fifteen minutes to the second.
  order: [
    ['sky-water', 2], ['sky-first', 2], ['sky-breath', 1], ['sky-pulse', 1], ['sky-current', 3], ['sky-lift', 1], ['sky-dance', 3], ['sky-higher', 2],
    ['sky-falling', 1], ['sky-elegy', 2], ['sky-tears', 2], ['sky-silence', 1], ['sky-gathering', 1], ['sky-storm', 3], ['sky-eye', 2], ['sky-breaks', 3], ['sky-stairs', 2], ['sky-held', 1],
    ['sky-opens', 3], ['sky-wings', 1], ['sky-joy', 4], ['sky-all', 3], ['sky-summit', 2], ['sky-afterglow', 1], ['sky-last', 1],
  ],
};
