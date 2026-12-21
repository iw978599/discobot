import type { Hits, Placed, SampleSong } from '../sampleSong';
import { at, bars, every, held, inKey, louder, moved, points, ramp, rising, vibrato } from './helpers';

// Halcyon Gate: uplifting trance in F sharp minor (written in A minor and moved down three semitones), a tone higher from the climax, after the way the genre builds and breaks, on a tune of its own.
// A rolling bass ducked under the kick, a pluck looping every twelve sixteenths against the bar so its accent
// walks, a supersaw lead whose filter opens across the whole song (an envelope, not a scene's
// automation), a breakdown with the pad swelling on another instrument, and a build whose tempo climbs from
// 138 to 140 while the snare rolls up in pitch and the low end is cut away for the drop.

const STEPS = 8 * 16;
const CHORDS = [['A3', 'C4', 'E4'], ['F3', 'A3', 'C4'], ['G3', 'B3', 'D4'], ['E3', 'G3', 'B3']];
const ROOTS = ['A1', 'F1', 'G1', 'E1'];

// The bass rolls on every off-beat and the sixteenth after it, an octave up on the last.
const roll = (velocity = 0.9): Placed[][] => bars(8, bar => {
  const root = ROOTS[bar % 4], high = root.replace('1', '2');
  return [2, 3, 6, 7, 10, 11, 14, 15].map((step): Placed => [step, step === 15 ? high : root, 1, step % 4 === 2 ? velocity : velocity * 0.7]);
});
// The pluck: twelve sixteenths on notes every chord can take, looping against the bar of sixteen.
const PLUCK: Placed[][] = [[[0, 'A4', 1, 0.9], [1, 'E5', 1, 0.6], [2, 'C5', 1, 0.7], [3, 'A5', 1, 0.8], [4, 'E5', 1, 0.6], [5, 'C5', 1, 0.7],
  [6, 'A4', 1, 0.85], [7, 'E5', 1, 0.6], [8, 'B4', 1, 0.7], [9, 'E5', 1, 0.8], [10, 'C5', 1, 0.6], [11, 'E5', 1, 0.7]]];
const pad = (velocity = 0.7): Placed[][] => bars(8, bar => [[0, CHORDS[bar % 4], 16, velocity]]);
// The theme, eight bars of its own over the four chords.
const THEME: Placed[][] = [
  [[0, 'E5', 3, 0.9], [3, 'A5', 3, 0.85], [6, 'C6', 2, 0.9], [8, 'B5', 2, 0.8], [10, 'A5', 4, 0.85], [14, 'G5', 2, 0.75]],
  [[0, 'A5', 6, 0.9], [6, 'C6', 2, 0.85], [8, 'F5', 4, 0.8], [12, 'A5', 4, 0.8]],
  [[0, 'B5', 3, 0.9], [3, 'D6', 3, 0.9], [6, 'B5', 2, 0.8], [8, 'G5', 4, 0.8], [12, 'D5', 2, 0.7], [14, 'G5', 2, 0.8]],
  [[0, 'E5', 8, 0.85], [8, 'G5', 2, 0.8], [10, 'B5', 2, 0.85], [12, 'E6', 4, 0.95]],
  [[0, 'E5', 3, 0.9], [3, 'A5', 3, 0.85], [6, 'C6', 2, 0.9], [8, 'E6', 2, 0.9], [10, 'D6', 4, 0.85], [14, 'C6', 2, 0.8]],
  [[0, 'A5', 6, 0.9], [6, 'C6', 2, 0.85], [8, 'F6', 4, 0.95], [12, 'E6', 4, 0.85]],
  [[0, 'D6', 3, 0.9], [3, 'B5', 3, 0.85], [6, 'G5', 2, 0.8], [8, 'B5', 4, 0.85], [12, 'D6', 4, 0.9]],
  [[0, 'E6', 12, 1], [12, 'B5', 4, 0.7]],
];
// A counter-melody on a bell for the climax: long notes above the theme.
const COUNTER: Placed[][] = bars(8, bar => [[0, ['E6', 'C6', 'D6', 'B5'][bar % 4], 8, 0.6], [8, ['A6', 'A6', 'G6', 'G6'][bar % 4], 8, 0.5]]);

const HATS: Array<[number, number]> = bars(16, step => [step, step % 4 === 2 ? 0.35 : 0.2]);
const GROOVE: Hits = { kick: [0, 4, 8, 12], clap: at(0.9, 4, 12), openHH: at(0.7, 2, 6, 10, 14), closedHH: HATS, extra1: at(0.4, 1, 3, 5, 7, 9, 11, 13, 15) };
const withCrash = (beats: Hits[]): Hits[] => beats.map((beat, bar) => (bar === 0 ? { ...beat, crash: [0] } : beat));
const LIFT: Hits = { ...GROOVE, ride: at(0.35, 2, 6, 10, 14) };
// The roll: quarters, then eighths, then sixteenths, then sixteenths doubled and tripled, louder all the way.
const ROLL: Hits[] = bars(8, bar => ({
  snare: bar < 2 ? rising(0.4 + bar * 0.05, 0.55, [0, 4, 8, 12])
    : bar < 4 ? rising(0.5 + (bar - 2) * 0.05, 0.65, [0, 2, 4, 6, 8, 10, 12, 14])
      : bar < 7 ? rising(0.6 + (bar - 4) * 0.05, 0.85, bars(16, step => step))
        : bars(16, (step): [number, number, number] => [step, Math.min(1, 0.85 + step * 0.01), step < 8 ? 2 : 3]),
  kick: bar < 6 ? [0, 4, 8, 12] : [], closedHH: HATS,
}));
const OUT: Hits[] = bars(8, bar => (bar < 6 ? GROOVE : bar === 6 ? { kick: [0, 4, 8, 12], closedHH: HATS } : { kick: [0] }));

// The climax and what follows, a tone above the rest.
const raised = (lane: Placed[][]) => lane.map(bar => moved(bar, 2));

export const HALCYON_GATE: SampleSong = inKey({
  id: 'halcyon-gate', name: 'Halcyon Gate', genre: 'Trance',
  hint: 'Uplifting trance in F sharp minor at 138 BPM, rising to 140 in the build: a rolling bass ducked under the kick, a pluck looping every twelve sixteenths so its accent walks across the bar, a supersaw theme whose filter opens across the whole song, a breakdown where the pad swells on another instrument, a snare roll rising in pitch while the low end is cut away for the drop, and a shaker on a drum row of its own',
  tempo: 138, kit: 'tr-909', drumVolume: 0.5, level: 0.6,
  lanes: [
    { preset: 'builtin-bass-virus', name: 'Rolling Bass', sound: { duck: 0.65, fxSends: { reverb: 0 } } },
    { preset: 'builtin-pluck-pro', name: 'Twelve Pluck', sound: { gain: 1.4, pan: -0.25, duck: 0.4, fxSends: { delay: 0.35, reverb: 0.25, auxA: 0.2 } } },
    { preset: 'builtin-pad-jupiter', name: 'Gate Pad', sound: { duck: 0.5, fxSends: { reverb: 0.45, auxB: 0.3 } } },
    { preset: 'builtin-lead-supersaw', name: 'Supersaw Theme', sound: { gain: 1.5, pan: 0.1, duck: 0.3, fxSends: { delay: 0.25, reverb: 0.35 } } },
    { preset: 'builtin-fx-riser', name: 'Riser', sound: { pan: 0.3, fxSends: { reverb: 0.5, auxB: 0.4 } } },
  ],
  rows: { extra1: { percType: 'shaker', volume: 0.5, pan: 0.3 } },
  drums: { clap: { reverbSend: 0.6 }, openHH: { reverbSend: 0.2 }, kick: { reverbSend: 0 } },
  drumSends: { reverb: 0.25, delay: 0.05 },
  effects: {
    delay: { enabled: true, feedback: 0.4, mix: 0.25, sync: '1/8d' },
    reverb: { enabled: true, kind: 'hall', decay: 3.2, mix: 0.25, preDelay: 0.03 },
    chorus: { enabled: true, mix: 0.2, depth: 0.4, rate: 0.5 },
    aux: [{ kind: 'echo', level: 0.4, main: 0.326, shape: 0.5, sync: '1/4d' }, { kind: 'hall', level: 0.6, main: 4, shape: 0.4 }],
  },
  // The theme's filter, opening over the song and closing at its end; the chorus thickening for the climax.
  envelopes: [
    { target: 'lane:4:cutoff', points: [[0, 0, 900], [3, 0, 2500], [4, 0, 1800], [5, 0, 6000], [5, 8, 12000], [6, 0, 4000], [7, 0, 900]] },
    { target: 'fx:chorus.mix', points: [[0, 0, 0.1], [5, 0, 0.1], [5, 8, 0.45], [6, 0, 0.2]] },
  ],
  scenes: [
    // The kick, the hats and the bass behind a filter that opens.
    { id: 'gate-intro', name: 'Intro', color: 'blue', bars: 8, laneBars: { 2: 1 }, loops: { 2: 12 }, lanes: { 1: roll(0.8), 2: louder(PLUCK, 0.6) },
      drums: bars(8, bar => (bar < 4 ? { kick: [0, 4, 8, 12], closedHH: HATS } : { kick: [0, 4, 8, 12], closedHH: HATS, openHH: at(0.5, 2, 6, 10, 14) })),
      automation: { 1: { cutoff: ramp(STEPS, 300, 1600) }, 2: { cutoff: points(16, { 0: 600, 15: 600 }) } },
      drumAutomation: { openHH: { tone: ramp(STEPS, 0.3, 0.7) } } },
    { id: 'gate-groove', name: 'Groove', color: 'green', bars: 8, laneBars: { 2: 1 }, loops: { 2: 12 }, shares: { 1: 'roll', 2: 'pluck' },
      lanes: { 1: roll(), 2: PLUCK }, drums: withCrash(every(8, GROOVE)),
      automation: { 2: { cutoff: points(16, { 0: 1800, 6: 3200, 11: 1800 }) } }, ramps: { 2: ['cutoff'] } },
    { id: 'gate-lift', name: 'Lift', color: 'teal', bars: 8, shares: { 1: 'roll', 2: 'pluck' }, lanes: { 3: pad(0.6) }, drums: withCrash(every(8, LIFT)),
      automation: { 3: { level: ramp(STEPS, 0.3, 0.8) } } },
    // No kick and no bass: the pad swells on the CS-80 and the theme is heard alone on a soft lead.
    { id: 'gate-breakdown', name: 'Breakdown', color: 'violet', bars: 8, shares: { 2: 'pluck', 4: 'theme' },
      sounds: { 3: { preset: 'builtin-pad-cs80-swell', sound: { duck: 0 } }, 4: { preset: 'builtin-lead-soft', sound: { ...vibrato(0.15) } } },
      lanes: { 3: pad(0.75), 4: THEME },
      drums: bars(8, bar => (bar === 7 ? { clap: rising(0.3, 0.8, [8, 10, 12, 13, 14, 15]) } : bar === 0 ? { crash: [0] } : {})),
      // The echo throws the theme's last notes back into the reverb.
      fx: { 'delay.feedback': points(STEPS, { 0: 0.4, 96: 0.4, 112: 0.75, 127: 0.4 }), 'reverb.mix': points(STEPS, { 0: 0.3, 127: 0.45 }) }, fxRamps: ['delay.feedback', 'reverb.mix'] },
    // The build speeds up from 138 to 140, the snare rolls up in pitch, the riser climbs and the low end is cut.
    { id: 'gate-build', name: 'Build', color: 'pink', bars: 8, tempo: 138, tempoTo: 140, shares: { 2: 'pluck' },
      lanes: { 3: pad(0.6), 5: [[[0, 'A3', 16, 0.8]], [], [], [], [[0, 'A4', 16, 0.9]], [], [], []] },
      drums: ROLL,
      drumAutomation: { snare: { tune: points(STEPS, { 0: -0.5, 127: 0.7 }), reverbSend: ramp(STEPS, 0.3, 1) } }, drumRamps: { snare: ['tune'] },
      automation: { 5: { cutoff: ramp(STEPS, 400, 9000) } },
      fx: { 'eq.low': points(STEPS, { 0: 0, 96: -4, 127: -10 }), 'reverb.mix': points(STEPS, { 0: 0.25, 127: 0.5 }) }, fxRamps: ['eq.low', 'reverb.mix'] },
    // Everything, at 140 and a tone higher, the riser's lane now a bell playing a counter-melody.
    { id: 'gate-climax', name: 'Climax', color: 'red', bars: 8, tempo: 140, laneBars: { 2: 1 }, loops: { 2: 12 }, shares: { 1: 'roll-raised', 2: 'pluck-raised' },
      sounds: { 5: { preset: 'builtin-pluck-bell', sound: { gain: 0.8 } } },
      lanes: { 1: raised(roll()), 2: raised(PLUCK), 3: raised(pad(0.7)), 4: raised(THEME), 5: raised(COUNTER) }, drums: withCrash(every(8, LIFT)),
      automation: { 2: { cutoff: points(16, { 0: 1800, 6: 3200, 11: 1800 }) } }, ramps: { 2: ['cutoff'] },
      fx: { 'eq.low': held(STEPS, 0) } },
    // Down again to 138 by the end, the theme gone, the drums thinning.
    { id: 'gate-outro', name: 'Outro', color: 'blue', bars: 8, tempo: 140, tempoTo: 138, shares: { 1: 'roll-raised', 2: 'pluck-raised' }, lanes: { 3: raised(louder(pad(), 0.7)) }, drums: OUT,
      automation: { 3: { level: ramp(STEPS, 0.7, 0.05) } } },
  ],
  // 112 bars at 138 to 140 BPM: three minutes and fifteen seconds.
  order: [['gate-intro', 2], ['gate-groove', 2], ['gate-lift', 1], ['gate-breakdown', 2], ['gate-build', 1], ['gate-climax', 4], ['gate-outro', 2]],
}, -3);
