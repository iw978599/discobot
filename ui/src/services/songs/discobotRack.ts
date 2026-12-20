import type { SongGuest } from '../sampleSong';
import { featured } from './helpers';

// Discobot Rack, a guest modular synth: its settings are a whole patch (modules, knobs and cables), written here
// in its own shape, read from its source. Only the knobs that are turned are named; the rack fills in the rest.
//
// The patch is three instruments. Every scene has the same modules under the same ids, because the rack then
// carries on from one scene to the next and only its knobs move; other modules would be made afresh.
//  - The bass: a Discobot Lane on Synth 1, set to Play, so the lane's notes sound two oscillators through a ladder
//    filter and come back to the lane. A lane gives the rack one note at a time.
//  - The flock: a Discobot Lane on Synth 3, set to Listen, so a crowd of small oscillators gathers round the top
//    note of each of the choir's chords while the choir goes on sounding.
//  - The bells: the rack's own sequencer, stepped by a rhythm spread round sixteen steps. It follows Discobot's
//    beat count, which runs on through every scene, so it suits scenes in 4/4 only.
// With the site not allowed, Synth 1 plays its own preset instead and the rest of the song is whole without it.
export const RACK_GUEST: SongGuest = { id: 'c0000000-0000-4000-8000-000000000004', url: featured('Discobot Rack'), name: 'Discobot Rack', sends: { reverb: 0.35, delay: 0.1 } };

export interface RackSettings {
  // the ladder's cutoff in hertz, its peak, how far the envelope and the slow wave move it, and the drive after it
  cutoff: number; peak: number; amount: number; sweep: number; drive: number;
  // how loud the bass is on its way back to its lane, 0 to 1
  bass: number;
  // how long each bass note's filter takes to fall, in milliseconds
  fall: number;
  // how loud the flock is, how closely it keeps together and how far it strays, each 0 to 1
  flock: number; follow: number; spread: number;
  // how loud the bells are, how many of sixteen steps they strike, how bright, and how long the echo goes on
  bells: number; hits: number; turn: number; bright: number; repeats: number;
  // the bells' eight notes in semitones from C4, and the echo's time in milliseconds: absent, Copper Meridian's
  notes?: number[]; echo?: number;
}

type Knobs = Record<string, number>;
// E, G, B and D, which belong to every chord of the song, in semitones from C4. The rack's
// sequencer goes no higher than 24, and makes a C of anything above.
const BELL_NOTES = [16, 23, 19, 11, 14, 19, 7, 23];
const CABLES: Array<[from: string, to: string]> = [
  ['bass-lane.pitch', 'saw.pitch'], ['bass-lane.pitch', 'pulse.pitch'], ['saw.out', 'pair.in1'], ['pulse.out', 'pair.in2'], ['pair.out', 'ladder.in'],
  ['bass-lane.gate', 'filter-env.gate'], ['filter-env.out', 'moves.in1'], ['slow.out', 'moves.in2'], ['bass-lane.velocity', 'moves.in3'], ['moves.out', 'ladder.move'],
  ['bass-lane.gate', 'bass-env.gate'], ['bass-env.out', 'bass-amp.move'], ['ladder.out', 'dirt.in'], ['dirt.out', 'bass-amp.in'], ['bass-amp.out', 'bass-lane.left'],
  ['choir-lane.pitch', 'flock.pitch'], ['choir-lane.gate', 'swell.gate'], ['swell.out', 'flock.follow'],
  ['flock.left', 'flock-left.in'], ['flock.right', 'flock-right.in'], ['swell.out', 'flock-left.move'], ['swell.out', 'flock-right.move'], ['flock-left.out', 'flock-out.left'], ['flock-right.out', 'flock-out.right'],
  ['ring.out', 'tune.clock'], ['tune.pitch', 'bell.pitch'], ['ring.out', 'bell-env.gate'], ['bell-env.out', 'bell.move'], ['bell-env.out', 'bell-amp.move'], ['bell.out', 'bell-amp.in'],
  ['bell-amp.out', 'echo.in'], ['echo.out', 'across.in'], ['wander.out', 'across.move'], ['across.left', 'bell-out.left'], ['across.right', 'bell-out.right'],
];

export function rackPatch(set: RackSettings, name = 'Copper Meridian', tempo = 116) {
  const module = (id: string, type: string, row: number, knobs: Knobs = {}, data?: unknown) => ({ id, type, row, knobs, ...(data === undefined ? {} : { data }) });
  const end = (text: string) => { const [id, jack] = text.split('.'); return { module: id, jack }; };
  return {
    version: 1, name, tempo, volume: 0.8, seed: 7,
    modules: [
      module('bass-lane', 'discobot-lane', 0, { lane: 0, mode: 0 }),
      module('saw', 'oscillator', 0, { shape: 0.72 }), module('pulse', 'oscillator', 0, { shape: 1, tune: 0.07 }), module('pair', 'mixer', 0, { level1: 0.7, level2: 0.45 }),
      module('ladder', 'ladder', 0, { cutoff: set.cutoff, peak: set.peak, amount: set.amount }),
      module('filter-env', 'envelope', 1, { attack: 2, decay: set.fall, sustain: 0.1, release: 90 }),
      module('slow', 'lfo', 1, { rate: 0.06, shape: 0 }), module('moves', 'mixer', 1, { level1: 0.8, level2: set.sweep, level3: 0.25 }),
      module('bass-env', 'envelope', 1, { attack: 2, decay: 260, sustain: 0.55, release: 70 }), module('dirt', 'drive', 1, { amount: set.drive }), module('bass-amp', 'amplifier', 1, { level: set.bass }),
      module('choir-lane', 'discobot-lane', 2, { lane: 2, mode: 1 }),
      module('swell', 'envelope', 2, { attack: 1200, decay: 2000, sustain: 0.7, release: 2500 }), module('flock', 'flock', 2, { follow: set.follow, spread: set.spread, speed: 0.25 }),
      module('flock-left', 'amplifier', 2), module('flock-right', 'amplifier', 2), module('flock-out', 'output', 2, { volume: set.flock }),
      module('ring', 'euclid', 3, { steps: 16, hits: set.hits, turn: set.turn }), module('tune', 'sequencer', 3, { steps: 8 }, { steps: (set.notes ?? BELL_NOTES).map(note => ({ volts: note / 12, on: true })) }),
      module('bell', 'fm-pair', 3, { ratio: 3.5, depth: set.bright }), module('bell-env', 'envelope', 3, { attack: 1, decay: 600, sustain: 0, release: 500 }), module('bell-amp', 'amplifier', 3),
      // Three sixteenths at 116 BPM.
      module('echo', 'tape-echo', 3, { time: set.echo ?? 388, repeats: set.repeats, wow: 0.25, mix: 0.4 }),
      module('wander', 'lfo', 3, { rate: 0.11, shape: 1 }), module('across', 'panner', 3, { amount: 0.6 }), module('bell-out', 'output', 3, { volume: set.bells }),
    ],
    cables: CABLES.map(([from, to], index) => ({ id: `c${index + 1}`, from: end(from), to: end(to) })),
  };
}
