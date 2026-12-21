import type { Hits, Placed, SampleSong } from '../sampleSong';
import { at, bars, every, louder, perStep, points, ramp } from './helpers';

// Paper Clicks: microhouse in E major, after the clicks-and-cuts house of the early two-thousands. Small sounds
// looping at lengths that never meet: a blip every five sixteenths, a kalimba every eleven, felt-piano chords
// every twenty-eight, all against the bar's sixteen, so the pattern is never the same twice. Notes and hits are
// left to chance, the hats double now and then, a rim, a shaker and a bongo sit on drum rows of their own, and
// the shaker and the hats move across the stereo field step by step.

const STEPS = 8 * 16;
// The bass: short notes, swung.
const BASS: Placed[][] = bars(2, bar => (bar === 0
  ? [[0, 'E1', 1, 0.95], [3, 'E1', 1, 0.6], [7, 'G#1', 1, 0.8], [10, 'E1', 1, 0.75], [13, 'D#1', 1, 0.7]]
  : [[0, 'E1', 1, 0.95], [3, 'E1', 1, 0.6], [6, 'B0', 1, 0.75], [10, 'C#1', 2, 0.8], [14, 'D#1', 1, 0.7]]));
const BLIP: Placed[][] = [[[0, 'B4', 1, 0.8], [2, 'E5', 1, 0.5, { probability: 0.7 }], [3, 'D#5', 1, 0.6, { ratchet: 2 }]]];
const KALIMBA: Placed[][] = [[[0, 'E5', 2, 0.8], [3, 'G#5', 1, 0.6], [5, 'B5', 2, 0.7], [8, 'D#6', 1, 0.5, { probability: 0.6 }], [9, 'F#5', 2, 0.65]]];
// Two chords that go round every twenty-eight sixteenths, a bar and three quarters.
const FELT: Placed[][] = [[[0, ['E3', 'G#3', 'B3', 'D#4', 'F#4'], 6, 0.7, { strum: 0.05 }], [10, ['B3', 'D#4', 'F#4'], 2, 0.45, { probability: 0.5 }]],
  [[0, ['C#3', 'E3', 'G#3', 'B3', 'D#4'], 6, 0.65, { strum: 0.05 }]]];
const GLASS: Placed[][] = bars(8, bar => (bar % 4 === 0 ? [[0, bar % 8 ? ['C#5', 'G#5'] : ['B4', 'F#5'], 16, 0.55]] : []));
const BLEEPS: Placed[][] = bars(8, bar => [[(bar * 5) % 16, ['E6', 'B6', 'G#6', 'D#7'][bar % 4], 1, 0.6], [(bar * 7 + 3) % 16, 'E7', 1, 0.4, { ratchet: 3 }]]);

// Hats on every sixteenth, most left to chance, a few doubled.
const HATS: Hits['closedHH'] = bars(16, (step): [number, number, number, number] => [step, step % 4 === 2 ? 0.45 : 0.22, step === 7 || step === 15 ? 2 : 1, step % 4 === 2 ? 1 : 0.6]);
const RIM: Hits['extra1'] = [[3, 0.6], [10, 0.7], [13, 0.4, 1, 0.5]];
const SHAKER: Hits['extra2'] = bars(16, (step): [number, number] => [step, step % 2 ? 0.25 : 0.4]);
const BONGO: Hits['extra3'] = [[6, 0.6], [7, 0.45], [11, 0.55, 1, 0.6], [14, 0.6]];
const DUST: Hits = { kick: at(0.85, 0, 4, 8, 12), extra1: RIM };
const CLICKS: Hits = { ...DUST, closedHH: HATS, extra2: SHAKER, clap: [[4, 0.6, 1, 0.7], [12, 0.7]] };
const ALL: Hits = { ...CLICKS, extra3: BONGO, openHH: [[14, 0.35, 1, 0.5]] };
// The shaker sways from one side to the other over a bar, the hats over two.
const swaying = (bars: number) => perStep(bars, 16, (_, step) => Number((Math.sin(step / 16 * Math.PI * 2) * 0.6).toFixed(3)) || 0);

export const PAPER_CLICKS: SampleSong = {
  id: 'paper-clicks', name: 'Paper Clicks', genre: 'Microhouse',
  hint: 'Microhouse in E major at 124 BPM, after the clicks-and-cuts house of the early two-thousands: a blip looping every five sixteenths, a kalimba every eleven and felt-piano chords every twenty-eight against the bar\'s sixteen, so the pattern never repeats; notes and hits left to chance and doubled now and then; a rim, a shaker and a bongo on drum rows of their own, the shaker swaying across the stereo field step by step; computer bleeps in the break, and a filter opening across the whole song',
  tempo: 124, kit: 'tr-707', drumSwing: 0.18, drumVolume: 0.8, level: 0.85,
  lanes: [
    { preset: 'builtin-bass-101', name: 'Click Bass', swing: true, sound: { duck: 0.35, fxSends: { reverb: 0 } } },
    { preset: 'builtin-pluck-blip', name: 'Five Blip', swing: true, sound: { pan: -0.4, fxSends: { delay: 0.35, auxA: 0.3 } } },
    { preset: 'builtin-keys-felt', name: 'Felt Chords', sound: { gain: 1.3, pan: 0.1, duck: 0.3, inserts: { chorus: { mix: 0.3, depth: 0.4, rate: 0.3 } }, fxSends: { reverb: 0.35, auxB: 0.25 } } },
    { preset: 'builtin-pluck-kalimba', name: 'Eleven Kalimba', swing: true, sound: { pan: 0.4, fxSends: { delay: 0.3, reverb: 0.3 } } },
    { preset: 'builtin-pad-glass', name: 'Glass', sound: { gain: 1.4, pan: -0.1, duck: 0.5, fxSends: { reverb: 0.5, auxB: 0.4 } } },
  ],
  rows: { extra1: { percType: 'sidestick', volume: 0.55, pan: -0.15 }, extra2: { percType: 'shaker', volume: 0.45 }, extra3: { percType: 'bongo', volume: 0.5, pan: 0.3 } },
  drums: { kick: { reverbSend: 0, tone: 0.4 }, clap: { reverbSend: 0.6 } },
  drumSends: { reverb: 0.25, delay: 0.15 },
  effects: {
    delay: { enabled: true, feedback: 0.4, mix: 0.2, sync: '1/8t' },
    reverb: { enabled: true, kind: 'room', decay: 1.6, mix: 0.2, preDelay: 0.01 },
    chorus: { enabled: true, mix: 0.15, depth: 0.4, rate: 0.4 },
    aux: [{ kind: 'echo', level: 0.4, main: 0.161, shape: 0.5, sync: '1/16t' }, { kind: 'chorus', level: 0.5, main: 0.5, shape: 0.5 }],
  },
  envelopes: [
    { target: 'lane:3:cutoff', points: [[0, 0, 600], [2, 0, 900], [3, 0, 3000], [4, 0, 1200], [5, 0, 5000], [6, 4, 7000], [7, 0, 1000]] },
    { target: 'fx:reverb.mix', points: [[0, 0, 0.15], [4, 0, 0.2], [4, 8, 0.45], [5, 0, 0.2], [7, 0, 0.35]] },
  ],
  scenes: [
    { id: 'paper-dust', name: 'Dust', color: 'blue', bars: 8, laneBars: { 2: 1 }, loops: { 2: 5 }, shares: { 2: 'blip' }, lanes: { 2: BLIP }, drums: every(8, DUST),
      drumAutomation: { extra1: { tune: perStep(8, 16, (bar, step) => (step === 10 ? (bar % 2 ? 0.3 : -0.2) : null)) } } },
    { id: 'paper-clicks', name: 'Clicks', color: 'teal', bars: 8, laneBars: { 1: 2 }, shares: { 1: 'bass', 2: 'blip' }, lanes: { 1: BASS }, drums: every(8, CLICKS),
      drumAutomation: { extra2: { pan: swaying(8) }, closedHH: { tone: ramp(STEPS, 0.3, 0.8) } }, drumRamps: { extra2: ['pan'] } },
    { id: 'paper-felt', name: 'Felt', color: 'green', bars: 8, laneBars: { 3: 2 }, loops: { 3: 28 }, shares: { 1: 'bass', 2: 'blip', 3: 'felt' }, lanes: { 3: FELT },
      drums: every(8, CLICKS), drumAutomation: { extra2: { pan: swaying(8) } }, drumRamps: { extra2: ['pan'] } },
    { id: 'paper-kalimba', name: 'Kalimba', color: 'violet', bars: 8, laneBars: { 4: 1 }, loops: { 4: 11 }, shares: { 1: 'bass', 2: 'blip', 3: 'felt', 4: 'kalimba' }, lanes: { 4: KALIMBA },
      drums: every(8, ALL), drumAutomation: { extra3: { tune: perStep(8, 16, (bar, step) => (step === 6 || step === 14 ? (bar % 3) * 0.2 - 0.2 : null)) } } },
    // No kick: the glass and the kalimba's lane bleeping as a computer, the chorus and the reverb opening up.
    { id: 'paper-hollow', name: 'Hollow', color: 'pink', bars: 8, shares: { 3: 'felt' },
      sounds: { 4: { preset: 'builtin-fx-computer', sound: { gain: 0.7 } } },
      lanes: { 4: BLEEPS, 5: GLASS }, drums: every(8, { closedHH: HATS, extra2: SHAKER, extra1: RIM }),
      fx: { 'chorus.mix': points(STEPS, { 0: 0.15, 64: 0.5, 127: 0.2 }), 'delay.mix': points(STEPS, { 0: 0.2, 127: 0.4 }) }, fxRamps: ['chorus.mix', 'delay.mix'] },
    { id: 'paper-everything', name: 'Everything', color: 'red', bars: 8, shares: { 1: 'bass', 2: 'blip', 3: 'felt', 4: 'kalimba' }, lanes: { 5: louder(GLASS, 0.8) },
      drums: bars(8, bar => (bar === 0 ? { ...ALL, crash: [[0, 0.4]] } : ALL)),
      drumAutomation: { extra2: { pan: swaying(8) }, closedHH: { pan: perStep(8, 16, (bar, step) => Number((Math.sin((bar * 16 + step) / 32 * Math.PI * 2) * 0.4).toFixed(3)) || 0) } }, drumRamps: { extra2: ['pan'] },
      fx: { 'delay.feedback': perStep(8, 16, (bar, step) => (bar % 4 === 3 && step >= 8 ? 0.75 : 0.4)) } },
    { id: 'paper-last', name: 'Last', color: 'blue', bars: 8, tempo: 124, tempoTo: 120, shares: { 2: 'blip', 4: 'kalimba' }, lanes: {},
      drums: bars(8, bar => (bar < 4 ? CLICKS : bar < 7 ? DUST : { extra1: at(0.5, 3) })),
      drumAutomation: { kick: { volume: ramp(STEPS, 0.85, 0.4) } } },
  ],
  // 104 bars at 124 BPM, the last eight slowing to 120: three minutes and twenty-two seconds.
  order: [['paper-dust', 2], ['paper-clicks', 2], ['paper-felt', 2], ['paper-kalimba', 2], ['paper-hollow', 1], ['paper-everything', 3], ['paper-last', 1]],
};
