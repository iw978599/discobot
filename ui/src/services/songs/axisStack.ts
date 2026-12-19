import type { SongGuest } from '../sampleSong';
import { featured } from './helpers';

// Axis Stack, a guest XY effects pad: each axis of its pad drives a stack of effects, and it keeps four
// sets of them. Its settings are its own (read from its page's source) and are written here in its
// own shape: the second set, Grit (a bit crusher and a downsampler across, a drive and a high-pass up),
// with Discobot's drums as its source. It takes the whole drum kit through the pad, so the drums leave
// Discobot's own mix (and its reverb send, hence `sends`) and come back through it; the four sets are
// the ones it comes with, since it needs all four.
//
// The pad is played by a gesture loop in beats ('beat' unit), which follows Discobot's tempo and
// the beat count it keeps. The beat counts on through every scene, and a 7/8 bar is three and a half
// beats, so in a song that changes metre a loop must be one beat long to land wherever
// a scene begins; in plain 4/4 a bar (4 beats) or two (8) do. A scene that holds no drums does not name
// the guest, which mutes it.
export const AXIS_GUEST: SongGuest = { id: 'c0000000-0000-4000-8000-000000000003', url: featured('Axis Stack'), name: 'Axis Stack', sends: { reverb: 0.2 } };
const axisFx = (type: string, param: string, lo: number, hi: number, curve: string, fixed: Record<string, number> = {}, opts: Record<string, string> = {}) => ({ type, param, lo, hi, curve, on: true, fixed, opts });
interface AxisLoop { len: number; pts: Array<[time: number, x: number, y: number]> }
const axisSet = (name: string, restX: number, restY: number, x: ReturnType<typeof axisFx>[], y: ReturnType<typeof axisFx>[], loop?: AxisLoop) => ({
  name, route: 'xy', restX, restY, x, y, loopOn: Boolean(loop),
  loop: loop ? { unit: 'beat', len: loop.len, start: 0, pts: loop.pts.map(([time, px, py]) => [time, px, py, 1]) } : null,
});
export const axisGrit = (restX: number, restY: number, loop?: AxisLoop) => ({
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
