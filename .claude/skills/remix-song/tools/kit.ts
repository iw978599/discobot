// Helpers for writing a mix module from the analysis: the chords under any bar of the recording, voiced, and the sung
// lines that fall in any stretch of it, placed as sung. A scene that takes bars 24 to 31 of the recording gets the
// chords those bars had and the lines sung in them: `chords(24, 8)`, `sung(24, 8)`.
import { readFileSync } from 'node:fs';
import type { Line } from './build.mts';

export type Note = [number, string | string[], number, number?, any?];
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const KINDS: Record<string, number[]> = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus4: [0, 5, 7], '5': [0, 7] };
const midi = (pc: number, octave: number) => pc + 12 * (octave + 1), named = (m: number) => `${NAMES[m % 12]}${Math.floor(m / 12) - 1}`;
export const parse = (chord: string) => { const m = /^([A-G]#?)(.*)$/.exec(chord); if (!m) throw new Error(`not a chord: ${chord}`); return { root: NAMES.indexOf(m[1]), kind: KINDS[m[2]] ?? KINDS[''], minor: m[2].startsWith('m') && !m[2].startsWith('maj') }; };
// The chord's root in the octave from E of `octave` up: `root('Am', 1)` is A1, `root('D', 1)` D2.
export const root = (chord: string, octave = 1, up = 0) => { const r = parse(chord).root, low = midi(4, octave); return named(low + ((r - 4 + 12) % 12) + up); };
// Close voicing from the root, up from E of `octave`, the fifth left out of a seventh chord; `top` adds the octave.
export const voice = (chord: string, octave = 3, top = false) => { const { root: r, kind } = parse(chord), low = midi(4, octave) + ((r - 4 + 12) % 12); const k = kind.length > 3 ? kind.filter(x => x !== 7) : kind; return [...k.map(x => named(low + x)), ...(top ? [named(low + 12)] : [])]; };
// Notes of a chord for a melody or arpeggio, from low to high over two octaves.
export const tones = (chord: string, octave = 4) => { const { root: r, kind } = parse(chord), low = midi(4, octave) + ((r - 4 + 12) % 12); return [...kind, ...kind.map(x => x + 12)].map(x => named(low + x)); };

export function load(W: string, tempo: number) {
  const A = JSON.parse(readFileSync(`${W}/analysis.json`, 'utf8'));
  let lib: Record<string, { bar: number; beat: number; text: string }> = {};
  try { lib = JSON.parse(readFileSync(`${W}/lib-${tempo}.json`, 'utf8')); } catch { /* no singing cut at this tempo */ }
  const sectionAt = (bar: number) => A.sections.find((s: any) => bar >= s.bar && bar < s.bar + s.bars) ?? A.sections.at(-1);
  // The chord sounding on each beat of a bar, carried on from the bars before.
  const beatsOf = (bar: number): string[] => {
    let last = 'C'; const out: string[] = [];
    for (let b = Math.max(0, bar - 8); b <= bar; b++) { const s = sectionAt(b), row = (s.chords[b - s.bar] ?? '').split(' '); for (const c of row) { if (c && c !== '.') last = c; if (b === bar) out.push(last); } }
    return out;
  };
  // Two chords a bar (the first and third beats), as many bars as asked, starting at `bar` of the recording.
  const chords = (bar: number, n: number): Array<[string, string]> => Array.from({ length: n }, (_, i) => { const b = beatsOf(bar + i); return [b[0], b[Math.floor(b.length / 2)] ?? b[0]]; });
  // The lines sung in bars `bar` to `bar + n - 1`, as the plan writes them: a line that starts in the last beat before the
  // first bar belongs to this stretch, one starting in the last beat of the stretch belongs to the next.
  const sung = (bar: number, n: number, gain = 1): Line[] => Object.entries(lib).filter(([name]) => /^l\d+$/.test(name)).flatMap(([name, c]) => {
    const at = c.bar - bar + (c.beat >= 3 ? 1 : 0);
    return at >= 0 && at < n ? [[name, c.bar - bar, gain] as Line] : [];
  });
  return { A, lib, chords, sung, sectionAt };
}
// Each bar's notes from the bar's two chords: `play(chords, (c, step) => …)` with the steps listed.
export const play = (bars: Array<[string, string]>, steps: number[], make: (chord: string, step: number, bar: number) => Note | Note[] | null): Note[][] =>
  bars.map((pair, bar) => steps.flatMap(step => { const n = make(pair[step < 8 ? 0 : 1], step, bar); return n === null ? [] : (Array.isArray(n[0]) || typeof n[0] === 'object' ? n as Note[] : [n as Note]); }));
export const hold = (bars: Array<[string, string]>, make: (chord: string) => string[], level = .6): Note[][] =>
  bars.map(([a, b]) => (a === b ? [[0, make(a), 16, level]] : [[0, make(a), 8, level], [8, make(b), 8, level]]));
