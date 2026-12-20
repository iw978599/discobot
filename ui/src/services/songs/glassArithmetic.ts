import type { Hits, Placed, SampleSong } from '../sampleSong';
import { AXIS_GUEST, axisGrit } from './axisStack';
import { at, bars, held, louder, perStep, points, ramp, vibrato } from './helpers';

// Glass Arithmetic: IDM in C minor. A music box counts in elevens under a warm, slightly detuned pad while the
// drums are placed by sums (a step is hit where a multiple of the bar's number lands on it), so they sound broken
// and never are. The metre goes 5/4, 7/8, 4/4 and 3/4; one scene runs from 96 to 140 BPM and the next breaks into
// drill; the drums go through Axis Stack, a guest effects pad, and come out cleaner or worse in every scene.

const FIVE = 20, SEVEN = 14;
const BOX: Placed[][] = [[[0, 'G5', 2, 0.8], [2, 'D#5', 1, 0.6], [3, 'C6', 2, 0.75], [5, 'A#5', 1, 0.55, { probability: 0.8 }], [6, 'D5', 2, 0.7], [8, 'G5', 1, 0.5], [9, 'F5', 2, 0.65]]];
const CHORDS = [['C3', 'G3', 'D#4', 'A#4'], ['G#2', 'D#3', 'C4', 'G4'], ['F3', 'C4', 'D#4', 'G4'], ['D#3', 'A#3', 'D4', 'G4']];
const ROOTS = ['C2', 'G#1', 'F1', 'D#1'];
// A chord every two bars, held through both.
const pad = (per: number, velocity = 0.7) => bars(8, (bar): Placed[] => (bar % 2 === 0 ? [[0, CHORDS[bar / 2], per * 2, velocity]] : []));
const bass = (per: number) => bars(8, (bar): Placed[] => {
  const root = ROOTS[Math.floor(bar / 2)];
  return bar % 2 === 0 ? [[0, root, 5, 0.95], [per - 5, root, 2, 0.7]] : [[3, root, 3, 0.85], [per - 4, root, 1, 0.6, { ratchet: 2 }], [per - 2, root, 2, 0.8]];
});
const SCALE = ['C5', 'D5', 'D#5', 'G5', 'A#5', 'C6', 'D6', 'G6'];
const unique = (steps: number[]) => [...new Set(steps)].sort((a, b) => a - b);
// Blips where the sums say, walking the scale; some stutter, some stay away.
const blips = (per: number) => bars(8, (bar): Placed[] => unique([(bar * 3 + 1) % per, (bar * 5 + 6) % per, (bar * 7 + 9) % per])
  .map((step, index): Placed => [step, SCALE[(bar * 3 + index * 2) % SCALE.length], 1, Number((0.7 - index * 0.1).toFixed(1)), index === 1 ? { ratchet: 3 } : { probability: 0.8 }]));
const MELODY: Placed[][] = [
  [[0, 'G4', 8, 0.8], [10, 'A#4', 6, 0.7], [16, 'C5', 4, 0.75]], [[0, 'D#5', 12, 0.85], [14, 'D5', 6, 0.7]],
  [[0, 'C5', 8, 0.8], [8, 'A#4', 4, 0.65], [12, 'G4', 8, 0.75]], [[0, 'G#4', 16, 0.75]],
  [[0, 'F4', 8, 0.75], [10, 'G4', 6, 0.7], [16, 'A#4', 4, 0.7]], [[0, 'C5', 12, 0.8], [14, 'D#5', 6, 0.8]],
  [[0, 'D5', 8, 0.8], [8, 'A#4', 12, 0.7]], [[0, 'G4', 20, 0.7]],
];
// The drums by sums. `busy` is about how much of the bar the hats take; above a half the kick and the snare
// gain a hit too.
const sums = (per: number, busy: number): Hits[] => bars(8, (bar): Hits => {
  const kicks = unique([0, (bar * 3 + 7) % per, ...(busy > 0.5 ? [(bar * 5 + 10) % per] : [])]);
  const back = Math.floor(per * 0.6), extra = (bar * 7 + 3) % per;
  const congas = unique([(bar * 4 + 5) % per, (bar * 9 + 2) % per]);
  return {
    kick: kicks.map((step): [number, number] => [step, step === 0 ? 1 : 0.75]),
    snare: [[back, 0.95], ...(busy > 0.5 && extra !== back ? [[extra, 0.55, 2] as [number, number, number]] : [])],
    closedHH: bars(per, step => step).filter(step => (step * 5 + bar * 3) % 10 < busy * 10)
      .map((step): [number, number, number, number] => [step, step % 4 === 0 ? 0.5 : 0.3, (step + bar) % 5 === 0 ? 3 : 1, 0.9]),
    extra1: congas.map((step, index): [number, number, number, number] => [step, index ? 0.4 : 0.6, 1, index ? 0.6 : 1]),
  };
});
// The drill: every drum in repeats, more of them as the bars go by.
const DRILL = bars(8, (bar): Hits => ({
  kick: [[0, 1], [3, 0.8, 2], [8, 0.9], ...(bar > 3 ? [[11, 0.8, 3] as [number, number, number]] : [])],
  snare: [[4, 1], [6, 0.5, bar > 1 ? 4 : 2], [10, 0.9, 1 + (bar % 4)], [13, 0.7, bar > 5 ? 4 : 2, 0.8]],
  closedHH: bars(SEVEN, (step): [number, number, number, number] => [step, 0.35, [1, 2, 4, 3][(step + bar) % 4], 0.85]),
  extra1: [[(bar * 3 + 1) % SEVEN, 0.7, 3]], extra2: at(0.5, 2, 9), ...(bar % 4 === 0 ? { crash: at(0.6, 0) } : {}),
}));
const wander = (per: number, width: number) => perStep(8, per, (bar, step) => Number((Math.sin((bar * per + step) * 0.7) * width).toFixed(3)) || 0);

// What the pad does to the drums in each scene. The gesture loops are one beat long or rest, since the beat count
// runs on through bars of five, three and a half and three beats and a longer loop would not land on them. They move
// along the crusher only: the drive, up the pad, brought the drums back 10 to 17 dB louder than they went in.
const CLEAN = axisGrit(0.08, 0);
const TICK = axisGrit(0, 0, { len: 1, pts: [[0, 0.1, 0], [0.7, 0.1, 0], [0.75, 0.38, 0], [0.95, 0.1, 0]] });
const CRUSHED = axisGrit(0, 0, { len: 1, pts: [[0, 0.2, 0], [0.5, 0.42, 0], [0.95, 0.2, 0]] });
const BROKEN = axisGrit(0, 0, { len: 1, pts: [[0, 0.15, 0], [0.24, 0.15, 0], [0.25, 0.48, 0], [0.5, 0.1, 0], [0.75, 0.5, 0], [0.95, 0.15, 0]] });
const WARM = axisGrit(0.16, 0);
const WORN = axisGrit(0.36, 0);
const through = (state: unknown) => ({ [AXIS_GUEST.id]: { volume: 1, state } });

export const GLASS_ARITHMETIC: SampleSong = {
  id: 'glass-arithmetic', name: 'Glass Arithmetic', genre: 'IDM',
  hint: 'IDM in C minor, in 5/4, 7/8, 4/4 and 3/4: an FM bell counting in elevens against every bar, a warm pad, drums placed by sums so they sound broken and never are, a scene that runs from 96 to 140 BPM and falls into drill with every drum in repeats, the drums played through the guest effects pad Axis Stack with other settings in each scene, a conga and a cowbell on drum rows of their own, hats wandering across the stereo field, and an ending that slows to 60',
  tempo: 96, kit: 'clean-analog', drumVolume: 0.7, level: 0.6, guests: [AXIS_GUEST],
  lanes: [
    { preset: 'builtin-bass-fm', name: 'Round Bass', sound: { duck: 0.3, fxSends: { reverb: 0 } } },
    { preset: 'builtin-pluck-bell', name: 'Music Box', sound: { gain: 2, pan: -0.25, fxSends: { delay: 0.3, reverb: 0.35 } } },
    { preset: 'builtin-pad-d50-breath', name: 'Warm Pad', sound: { ...vibrato(0.1, 0.4), duck: 0.4, inserts: { tone: -0.2 }, fxSends: { reverb: 0.4, chorus: 0.4 } } },
    { preset: 'builtin-pluck-blip', name: 'Blips', sound: { gain: 1.4, pan: 0.35, fxSends: { delay: 0.35, auxA: 0.4 } } },
    { preset: 'builtin-keys-fm-piano', name: 'Melody', sound: { pan: 0.05, fxSends: { delay: 0.2, reverb: 0.35, auxB: 0.3 } } },
  ],
  rows: { extra1: { percType: 'conga', volume: 0.5, delaySend: 0.5 }, extra2: { percType: 'cowbell', volume: 0.3, pan: 0.4 } },
  drums: { kick: { reverbSend: 0 }, snare: { reverbSend: 0.6 } },
  drumSends: { reverb: 0.2, delay: 0.15 },
  effects: {
    delay: { enabled: true, feedback: 0.5, mix: 0.25, sync: '1/8d' },
    reverb: { enabled: true, kind: 'hall', decay: 4, mix: 0.28, preDelay: 0.02, damping: 0.4 },
    chorus: { enabled: true, mix: 0.3, depth: 0.6, rate: 0.3 },
    aux: [{ kind: 'echo', level: 0.5, main: 0.156, shape: 0.6, sync: '1/16' }, { kind: 'hall', level: 0.6, main: 6, shape: 0.3 }],
  },
  envelopes: [
    { target: 'lane:3:cutoff', points: [[0, 0, 500], [2, 0, 2500], [4, 0, 900], [5, 0, 1500], [8, 0, 5000], [10, 0, 400]] },
    { target: 'fx:chorus.mix', points: [[0, 0, 0.15], [4, 0, 0.5], [5, 0, 0.2], [10, 0, 0.6]] },
  ],
  scenes: [
    { id: 'glass-count', name: 'Count', color: 'teal', signature: '5/4', bars: 8, laneBars: { 2: 1 }, loops: { 2: 11 }, shares: { 2: 'five' }, lanes: { 2: BOX, 3: pad(FIVE) },
      drums: sums(FIVE, 0.3), guests: through(CLEAN), drumAutomation: { closedHH: { pan: wander(FIVE, 0.6), volume: ramp(8 * FIVE, 0.1, 0.45) } } },
    { id: 'glass-divide', name: 'Divide', color: 'green', signature: '7/8', bars: 8, laneBars: { 2: 1 }, loops: { 2: 11 }, shares: { 2: 'seven' },
      lanes: { 1: bass(SEVEN), 2: BOX, 3: pad(SEVEN, 0.6), 4: blips(SEVEN) }, drums: sums(SEVEN, 0.6), guests: through(TICK),
      drumAutomation: { extra1: { tune: perStep(8, SEVEN, (bar, step) => ((bar * 4 + 5) % SEVEN === step ? Number(((bar % 5) * 0.2 - 0.4).toFixed(1)) : null)), pan: wander(SEVEN, 0.7) } } },
    // From 96 to 140, the mix thinning as it goes.
    { id: 'glass-carry', name: 'Carry', color: 'pink', bars: 8, tempo: 96, tempoTo: 140, laneBars: { 2: 1 }, loops: { 2: 11 },
      lanes: { 1: bass(16), 2: BOX, 4: blips(16) }, drums: sums(16, 0.8), guests: through(CRUSHED),
      drumAutomation: { snare: { tune: points(128, { 0: -0.4, 127: 0.6 }) } }, drumRamps: { snare: ['tune'] },
      fx: { 'eq.low': points(128, { 0: 0, 80: 0, 127: -9 }), 'delay.feedback': points(128, { 0: 0.4, 127: 0.8 }) }, fxRamps: ['eq.low', 'delay.feedback'] },
    { id: 'glass-drill', name: 'Drill', color: 'red', signature: '7/8', bars: 8, tempo: 140, shares: { 2: 'seven' },
      sounds: { 1: { preset: 'builtin-bass-wobble', sound: { inserts: { drive: 0.3 } } } }, lanes: { 1: bass(SEVEN), 3: pad(SEVEN, 0.55), 4: blips(SEVEN) },
      drums: DRILL, guests: through(BROKEN),
      drumAutomation: { snare: { tune: perStep(8, SEVEN, (bar, step) => Number((((bar * 3 + step) % 7) * 0.2 - 0.6).toFixed(1)) || 0) }, closedHH: { pan: wander(SEVEN, 0.8) } },
      fx: { 'eq.low': held(8 * SEVEN, 0) } },
    // No drums, so Axis Stack is not named and rests: the melody in three, on a felt piano.
    { id: 'glass-remainder', name: 'Remainder', color: 'violet', signature: '3/4', bars: 8, tempo: 84, laneBars: { 2: 1 }, loops: { 2: 11 },
      sounds: { 5: { preset: 'builtin-keys-felt' } },
      lanes: { 2: louder(BOX, 0.6), 3: pad(12, 0.6), 5: bars(8, (bar): Placed[] => [[0, [CHORDS[Math.floor(bar / 2)][0], CHORDS[Math.floor(bar / 2)][2]], 12, 0.6], [4, ['G4', 'A#4', 'C5', 'D#5', 'C5', 'G4', 'A#4', 'D5'][bar], 8, 0.75]]) },
      drums: bars(8, (): Hits => ({})), fx: { 'reverb.mix': points(96, { 0: 0.3, 95: 0.5 }) }, fxRamps: ['reverb.mix'] },
    { id: 'glass-proof', name: 'Proof', color: 'blue', signature: '5/4', bars: 8, shares: { 2: 'five' },
      lanes: { 1: bass(FIVE), 3: pad(FIVE), 4: louder(blips(FIVE), 0.8), 5: MELODY }, drums: sums(FIVE, 0.7), guests: through(WARM),
      drumAutomation: { closedHH: { pan: wander(FIVE, 0.6) }, snare: { delaySend: perStep(8, FIVE, (bar, step) => (step === 12 ? (bar % 2 ? 1 : 0.1) : null)) } } },
    { id: 'glass-zero', name: 'Zero', color: 'teal', bars: 8, tempo: 96, tempoTo: 60, laneBars: { 2: 1 }, loops: { 2: 11 }, lanes: { 2: louder(BOX, 0.8), 3: pad(16, 0.6) },
      drums: sums(16, 0.2).map((bar, index): Hits => (index < 5 ? bar : index < 7 ? { kick: at(0.7, 0) } : {})), guests: through(WORN),
      drumAutomation: { kick: { volume: ramp(128, 0.8, 0.3) } } },
  ],
  // Four minutes and 41 seconds.
  order: [['glass-count', 2], ['glass-divide', 2], ['glass-carry', 1], ['glass-drill', 2], ['glass-remainder', 2], ['glass-divide', 1], ['glass-carry', 1], ['glass-drill', 1], ['glass-proof', 2], ['glass-zero', 1]],
};
