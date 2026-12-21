import type { Hits, Placed, SampleSong } from '../sampleSong';
import { at, bars, every, inKey, louder, perStep, points, ramp } from './helpers';

// Harbour Static: dub techno in F minor (written in D minor and moved up three semitones), after the Berlin records that made a chord and its echo the whole
// song. One minor-ninth stab looping every twelve sixteenths against the four-four kick, its echo thrown into
// the reverb by the effects' automation, a sub bass under it, wind for tape hiss, and a melodica-like lead
// answering through the delay. The stab's filter and the delay's level move across the whole song by
// envelopes, and the last section slows from 118 to 112 as it fades.

const STEPS = 8 * 16;
const DM9 = ['D3', 'F3', 'A3', 'C4', 'E4'];
const GM9 = ['G3', 'A#3', 'D4', 'F4', 'A4'];
// The stab on the first and eighth of twelve sixteenths: a dotted rhythm that drifts across the bar.
const STAB: Placed[][] = [[[0, DM9, 1, 0.85], [7, DM9, 1, 0.55]]];
const STAB_TURN: Placed[][] = [[[0, GM9, 1, 0.8], [7, GM9, 1, 0.5]]];
const sub = (count = 8): Placed[][] => bars(count, bar => (bar % 4 === 3
  ? [[0, 'D1', 4, 0.95], [6, 'D1', 2, 0.7], [10, 'C1', 3, 0.8], [14, 'A0', 2, 0.75]]
  : [[0, 'D1', 4, 0.95], [6, 'D1', 2, 0.7], [10, 'D1', 4, 0.85]]));
const HISS: Placed[][] = [[[0, 'D4', 16, 0.5]], [], [], [], [[0, 'A3', 16, 0.45]], [], [], []];
// Organ chords on the off-beats, in the deep section only.
const ORGAN: Placed[][] = bars(8, bar => [2, 6, 10, 14].map((step): Placed => [step, bar % 2 ? ['A3', 'C4', 'E4', 'G4'] : ['F3', 'A3', 'C4', 'E4'], 1, step === 14 ? 0.7 : 0.55]));
// The melodica: a few notes, far apart, left to the echo.
const CALL: Placed[][] = [
  [[0, 'A4', 3, 0.8], [4, 'C5', 2, 0.7]], [], [[8, 'D5', 4, 0.8]], [],
  [[0, 'F5', 3, 0.75], [4, 'E5', 2, 0.65], [6, 'D5', 4, 0.7]], [], [[12, 'A4', 4, 0.7]], [],
];

const HATS: Array<[number, number, number, number]> = bars(16, (step): [number, number, number, number] => [step, step % 4 === 2 ? 0.5 : 0.2, 1, step % 4 === 2 ? 1 : 0.55]);
const PULSE: Hits = { kick: [0, 4, 8, 12], openHH: at(0.45, 2, 6, 10, 14) };
const DEEP: Hits = { ...PULSE, closedHH: HATS, extra1: [[4, 0.7], [12, 0.7], [15, 0.35, 1, 0.4]], extra2: bars(16, (step): [number, number] => [step, step % 2 ? 0.25 : 0.4]) };

export const HARBOUR_STATIC: SampleSong = inKey({
  id: 'harbour-static', name: 'Harbour Static', genre: 'Dub techno',
  hint: 'Dub techno in F minor at 118 BPM, after the Berlin records that made one chord and its echo the whole song: a minor-ninth stab looping every twelve sixteenths against the kick, its echo thrown into the reverb by the effects\' automation, a sub bass, wind for tape hiss, organ off-beats in the deep section, a melodica answering through the delay, a rim and a shaker on drum rows of their own, envelopes moving the stab\'s filter and the delay across the song, and a last section slowing from 118 to 112',
  tempo: 118, kit: 'tr-909', drumVolume: 0.5, level: 0.55,
  lanes: [
    { preset: 'builtin-bass-sub', name: 'Sub', sound: { gain: 3.4, duck: 0.3, fxSends: { reverb: 0 } } },
    { preset: 'builtin-keys-polysix', name: 'Chord Stab', sound: { gain: 0.9, pan: -0.1, inserts: { tone: -0.15, delay: { mix: 0.35, time: 0.375, feedback: 0.55, sync: '1/8d' } }, fxSends: { delay: 0.45, reverb: 0.5, auxB: 0.3 } } },
    { preset: 'builtin-fx-wind', name: 'Static', sound: { gain: 0.5, pan: 0.4, fxSends: { reverb: 0.3 } } },
    { preset: 'builtin-keys-m1-organ', name: 'Off-beat Organ', sound: { pan: 0.25, duck: 0.4, inserts: { tone: -0.3 }, fxSends: { delay: 0.3, reverb: 0.3 } } },
    { preset: 'builtin-lead-glass', name: 'Melodica', sound: { pan: 0.3, fxSends: { delay: 0.6, reverb: 0.45, auxA: 0.4 } } },
  ],
  rows: { extra1: { percType: 'sidestick', volume: 0.6, pan: -0.2, delaySend: 0.6 }, extra2: { percType: 'shaker', volume: 0.4, pan: 0.35 } },
  drums: { kick: { reverbSend: 0, tone: 0.35 }, openHH: { reverbSend: 0.4, delaySend: 0.4 } },
  drumSends: { reverb: 0.3, delay: 0.2 },
  effects: {
    delay: { enabled: true, feedback: 0.55, mix: 0.3, sync: '1/8d', color: 0.3 },
    reverb: { enabled: true, kind: 'spring', decay: 3.5, mix: 0.3, preDelay: 0.02, damping: 0.6 },
    aux: [{ kind: 'echo', level: 0.5, main: 0.381, shape: 0.6, sync: '1/4d' }, { kind: 'hall', level: 0.6, main: 5, shape: 0.5 }],
  },
  envelopes: [
    // The stab opens over the first half and closes over the second; the delay is louder in the middle.
    { target: 'lane:2:cutoff', points: [[0, 0, 500], [2, 0, 1200], [3, 0, 2600], [4, 0, 800], [5, 0, 3200], [6, 0, 400]] },
    { target: 'fx:delay.mix', points: [[0, 0, 0.2], [2, 0, 0.3], [3, 8, 0.45], [5, 0, 0.3], [6, 0, 0.5]] },
  ],
  scenes: [
    // Only the static, the stab behind its filter and hats that come and go.
    { id: 'harbour-haze', name: 'Haze', color: 'blue', bars: 8, laneBars: { 2: 1 }, loops: { 2: 12 }, lanes: { 2: louder(STAB, 0.8), 3: HISS },
      drums: every(8, { closedHH: HATS }),
      drumAutomation: { closedHH: { tone: ramp(STEPS, 0.2, 0.5) } } },
    { id: 'harbour-pulse', name: 'Pulse', color: 'teal', bars: 8, laneBars: { 2: 1 }, loops: { 2: 12 }, shares: { 1: 'sub', 2: 'stab' }, lanes: { 1: sub(), 2: STAB, 3: HISS },
      drums: every(8, { ...PULSE, closedHH: HATS }) },
    // The rim and the shaker; the echo thrown on the stab every fourth bar.
    { id: 'harbour-stab', name: 'Stab', color: 'green', bars: 8, shares: { 1: 'sub', 2: 'stab' }, lanes: { 3: HISS }, drums: every(8, DEEP),
      drumAutomation: { extra1: { delaySend: perStep(8, 16, (bar, step) => (step === 12 ? (bar % 4 === 3 ? 1 : 0.3) : null)) }, openHH: { tone: perStep(8, 16, (bar, step) => (step % 4 === 2 ? 0.4 + 0.05 * (bar % 4) : null)) } },
      fx: { 'delay.feedback': perStep(8, 16, (bar, step) => (bar % 4 === 3 && step >= 8 ? 0.82 : 0.55)), 'reverb.mix': points(STEPS, { 0: 0.3, 63: 0.4, 127: 0.3 }) }, fxRamps: ['reverb.mix'] },
    // No kick: the organ on the off-beats, the melodica, the stab on another chord.
    { id: 'harbour-deep', name: 'Deep', color: 'violet', bars: 8, laneBars: { 2: 1 }, loops: { 2: 12 },
      sounds: { 2: { preset: 'builtin-keys-juno', sound: { gain: 0.85, inserts: { tone: -0.25, delay: { mix: 0.4, time: 0.375, feedback: 0.6, sync: '1/8d' } } } } },
      lanes: { 2: STAB_TURN, 3: HISS, 4: ORGAN, 5: CALL }, drums: every(8, { closedHH: HATS, extra2: DEEP.extra2 }),
      fx: { 'reverb.mix': points(STEPS, { 0: 0.35, 127: 0.5 }), 'delay.feedback': points(STEPS, { 0: 0.55, 127: 0.75 }) }, fxRamps: ['reverb.mix', 'delay.feedback'] },
    { id: 'harbour-return', name: 'Return', color: 'red', bars: 8, shares: { 1: 'sub', 2: 'stab' }, lanes: { 4: louder(ORGAN, 0.8), 5: CALL },
      drums: bars(8, bar => (bar === 0 ? { ...DEEP, crash: [[0, 0.5]] } : DEEP)),
      fx: { 'delay.feedback': perStep(8, 16, (bar, step) => (bar % 2 && step >= 12 ? 0.8 : 0.55)) } },
    // Slowing from 118 to 112 as the drums leave and the echo is left alone.
    { id: 'harbour-fade', name: 'Fade', color: 'blue', bars: 8, tempo: 118, tempoTo: 112, shares: { 1: 'sub', 2: 'stab' }, lanes: { 3: HISS, 5: louder(CALL, 0.7) },
      drums: bars(8, bar => (bar < 4 ? DEEP : bar < 6 ? PULSE : { openHH: at(0.4, 2, 10) })),
      drumAutomation: { kick: { volume: ramp(STEPS, 0.8, 0.3) } } },
  ],
  // 112 bars at 118 BPM, the last sixteen slowing to 112: three minutes and fifty seconds.
  order: [['harbour-haze', 2], ['harbour-pulse', 2], ['harbour-stab', 3], ['harbour-deep', 2], ['harbour-return', 3], ['harbour-fade', 2]],
}, 3);
