import { transposeNote } from '../../utils/midiExport';
import type { Hits, Placed, SampleSong } from '../sampleSong';
import { FEATURED_GUESTS } from '../guests';

// What the songs in this folder are written with (docs: .claude/skills/sample-songs). Steps are sixteenths of
// the bar from 0: 16 in 4/4, 12 in 3/4 and 6/8, 20 in 5/4, 14 in 7/8, 24 in 12/8.

export const up = (note: string, semitones: number) => transposeNote(note, semitones) ?? note;
export const strum = (amount: number) => ({ strum: amount });
// A value for every step, from one level to another, or held.
export const ramp = (steps: number, from: number, to: number): Array<number | null> =>
  Array.from({ length: steps }, (_, index) => Number((from + (to - from) * index / Math.max(1, steps - 1)).toFixed(3)));
export const held = (steps: number, value: number): Array<number | null> => Array(steps).fill(value);
// Values only at some steps and nothing between, for automation that ramps (glides) from one to the next.
export const points = (steps: number, at: Record<number, number>): Array<number | null> =>
  Array.from({ length: steps }, (_, step) => (at[step] === undefined ? null : at[step]));
// Each step of each bar (`per` steps a bar) asked what it is.
export const perStep = (bars: number, per: number, value: (bar: number, step: number) => number | null): Array<number | null> =>
  Array.from({ length: bars * per }, (_, index) => value(Math.floor(index / per), index % per));
export const vibrato = (depth: number, rate = 5.5) => ({ lfo2: { enabled: true, target: 'vibrato', waveform: 'sine', rate, depth, sync: false, retrigger: true } });
export const glide = (seconds: number) => ({ portamento: { enabled: true, glide: seconds, fingered: false, speed: false } });
export const arp = (mode: string, rate: string, gate: number, octaves = 1) => ({ arpeggiator: { enabled: true, mode, rate, gate, octaves } });
// `count` bars, each made from its number.
export const bars = <T>(count: number, bar: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => bar(index));
// A bar of notes moved up or down, chords and all.
export const moved = (bar: Placed[], semitones: number): Placed[] =>
  bar.map(([step, notes, ...rest]): Placed => [step, Array.isArray(notes) ? notes.map(note => up(note, semitones)) : up(notes, semitones), ...rest]);
// Bars of notes made quieter or louder.
export const louder = (lane: Placed[][], by: number): Placed[][] =>
  lane.map(bar => bar.map(([step, notes, length, velocity = 0.9, extra]): Placed => [step, notes, length, Math.max(0.05, Math.min(1, Number((velocity * by).toFixed(3)))), extra]));
// One drum's hits, every bar the same.
export const every = (count: number, bar: Hits): Hits[] => bars(count, () => bar);
// Hits at strengths: `[step, velocity]` for each step listed.
export const at = (velocity: number, ...steps: number[]): Array<[number, number]> => steps.map(step => [step, velocity]);
// A run of hits rising in strength across the steps listed.
export const rising = (from: number, to: number, steps: number[]): Array<[number, number]> =>
  steps.map((step, index) => [step, Number((from + (to - from) * index / Math.max(1, steps.length - 1)).toFixed(3))]);
// The address of one of the guest instruments offered by name.
export const featured = (name: string) => FEATURED_GUESTS.find(guest => guest.name === name)!.url;
// A song written in one key and played in another: every note of every lane moved by so many semitones. Only for a
// song whose guests play no notes of their own, since a guest's settings are not moved.
export const inKey = (song: SampleSong, semitones: number): SampleSong => ({
  ...song,
  scenes: song.scenes.map(scene => ({ ...scene, lanes: Object.fromEntries(Object.entries(scene.lanes).map(([lane, notes]) => [lane, notes!.map(bar => moved(bar, semitones))])) })),
});
