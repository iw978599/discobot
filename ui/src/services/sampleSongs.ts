import type { Automation } from '../types';
import type { Hits, Placed, SampleSong, SongGuest } from './sampleSong';
import { featured, glide, held, inKey, ramp, up, vibrato } from './songs/helpers';
import { HALCYON_GATE } from './songs/halcyonGate';
import { VELVET_FILTER } from './songs/velvetFilter';
import { HARBOUR_STATIC } from './songs/harbourStatic';
import { PAPER_CLICKS } from './songs/paperClicks';
import { SEVEN_CORNERS } from './songs/sevenCorners';
import { CONCRETE_CANOPY } from './songs/concreteCanopy';
import { GLASS_ARITHMETIC } from './songs/glassArithmetic';
import { COPPER_MERIDIAN } from './songs/copperMeridian';
import { SKY_OPENS } from './songs/skyOpens';
import { RUBBER_CHICKEN } from './songs/rubberChicken';

// The songs offered on an empty project, each in another style and each showing off other parts of
// the app: time signatures, the recorded instruments, strummed and inverted chords, swing, the
// arpeggiator, the lanes' own effects, the aux buses, automation, instruments that change between
// scenes and, in five, a guest instrument. Every song plays all five lanes and lasts at least two minutes. Steps are sixteenths of the bar from 0; a bar of 3/4 or 6/8 has
// 12, 5/4 20, 7/8 14 and 12/8 24.

// A drum's automation with values from one step on and nothing elsewhere: a hit on a step without a value
// plays with the drum's own setting.
const segment = (total: number, start: number, values: Array<number | null>): Array<number | null> => Array.from({ length: total }, (_, step) => values[step - start] ?? null);
const chordBars = (chords: string[][], length: number, velocity: number): Placed[][] => chords.map((chord): Placed[] => [[0, chord, length, velocity]]);
const BARS_8 = 8 * 16;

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

// ---------------------------------------------------------------- Silver Satellite (space disco, 4/4)
// Five minutes in C sharp minor (written in A minor and moved up four semitones), after the space disco of the late seventies and its revival: an octave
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

const SILVER_SATELLITE: SampleSong = inKey({
  id: 'silver-satellite', name: 'Silver Satellite', genre: 'Space disco, 5 minutes',
  hint: 'Five minutes of space disco in C sharp minor: a beatless countdown at its own 96 BPM, then 120 with an octave bass, four on the floor, a string machine through a phaser, a sequencer arpeggio, a clavinet, a gliding lead with a vibrato and tom fills, breaks made by muting parts in their scenes, instruments that change between scenes, and Logic Rhythm, a guest drum machine, playing another pattern in each of three scenes',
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
    // The bridge (as written): through F, G and E minor to the E major that leads home, the lead gliding over long notes.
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
}, 4);

// In the order they are offered. No two are in the same key, which sampleSong.test.ts holds them to.
export const SAMPLE_SONGS: SampleSong[] = [HALCYON_GATE, VELVET_FILTER, RUBBER_CHICKEN, HARBOUR_STATIC, PAPER_CLICKS, SEVEN_CORNERS, CONCRETE_CANOPY, GLASS_ARITHMETIC, COPPER_MERIDIAN, SKY_OPENS, CATHEDRAL, SILVER_SATELLITE];
