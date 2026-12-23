// A regular version made from analysis.json alone: build it with build.mts as `<this file> <work folder> <out> full`.
// Steady, not a transcription: the owner heard the bar-by-bar copy of every transcribed note as "skittery and weird".
// Each section plays one pattern: the bass on the rhythm its bars agree on, the chord roots under it; the guitar
// strumming the chords in the rhythm it was heard to strum; keys holding the chords; the drums' usual bar, a crash on
// the section's first beat and a fill into the next. Sections heard alike take the chords their repeats agree on.
// Scenes are 8 bars where the tempo holds, else 4, each at its own tempo; the singing is as recorded (build.mts).
import type { Mix, Plan } from './build.mts';
import { readFileSync } from 'node:fs';
import { root, voice as close } from './kit.ts';

type N = [number, string | string[], number, number?];
type Hit = [number, number];
const W = process.argv[3], A = JSON.parse(readFileSync(`${W}/analysis.json`, 'utf8')), STEPS = A.stepsPerBar as number;
if (STEPS !== 16) throw new Error(`regular.ts writes 4/4 only, and this is ${A.signature}`);
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], KINDS: Record<string, number[]> = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus4: [0, 5, 7], '5': [0, 7] };
const note = (pc: number, octave: number) => `${NAMES[pc % 12]}${octave + Math.floor(pc / 12)}`;
// A chord voiced as a guitar would: root, fifth, octave, and the third or seventh above, from E2 up.
const guitar = (name: string): string[] => { const m = /^([A-G]#?)(.*)$/.exec(name)!, r = NAMES.indexOf(m[1]), k = KINDS[m[2]] ?? KINDS['']; const low = r >= 4 ? 2 : 3; return [note(r, low), note(r + 7, low), note(r + 12, low), ...k.slice(1).filter(x => x !== 7).map(x => note(r + 12 + x, low))]; };
const tempo = (bar: number, n: number) => +(240 * n / (A.bars[bar + n] - A.bars[bar])).toFixed(1);
const steady = (bar: number, n: number) => { const t = Array.from({ length: n }, (_, i) => tempo(bar + i, 1)); return Math.max(...t) / Math.min(...t) < 1.06; };
const split = (n: number, most: number) => { const out: number[] = []; for (const p of [8, 4, 2, 1].filter(p => p <= most)) while (n >= p) { out.push(p); n -= p; } return out; };

// Two chords a bar, on the 1 and the 3, carried on through bars that only continue one.
const halves = (s: any): Array<[string, string]> => { let last = 'C'; return s.chords.map((row: string) => { const c = row.split(' '); const first = c[0] !== '.' ? c[0] : last, third = c[2] !== '.' ? c[2] : c[1] !== '.' ? c[1] : first; last = c.filter(x => x !== '.').at(-1) ?? last; return [first, third] as [string, string]; }); };
const quality = (c: string) => { const m = /^([A-G]#?)(m(?!aj))?/.exec(c)!; return m[1] + (m[2] ?? ''); };
const most = <T,>(xs: T[], key: (x: T) => string) => { const n = new Map<string, number>(); for (const x of xs) n.set(key(x), (n.get(key(x)) ?? 0) + 1); return xs.reduce((a, b) => (n.get(key(b))! > n.get(key(a))! ? b : a)); };
// A section takes, bar by bar, the chord its repeats agree on (by root and major or minor), named as most of them name it.
const agreed = (s: any) => { const all = A.sections.filter((x: any) => x.kind === s.kind).map(halves), own = halves(s); return own.map((pair, i) => [0, 1].map(h => { const heard = all.map((x: any) => x[i]?.[h]).filter(Boolean) as string[], q = most([pair[h], ...heard], quality); return most([...heard.filter(c => quality(c) === quality(q)), ...(quality(pair[h]) === quality(q) ? [pair[h]] : [])], c => c); }) as [string, string]); };
// The steps most bars of a part play on, without a sixteenth straight after one already kept.
const rhythm = (bars: N[][], share: number) => { const count = new Array(16).fill(0); for (const b of bars) for (const st of new Set(b.map(n => n[0]))) count[st]++; const out: number[] = []; for (let st = 0; st < 16; st++) if (count[st] >= Math.max(1, bars.length * share) && out.at(-1) !== st - 1) out.push(st); return out; };
const tidy = (steps: number[] = []) => steps.filter((st, i) => steps[i - 1] !== st - 1);
// The groove most of the song plays, for a loud section whose own kick or snare was not heard.
const main = A.sections.filter((s: any) => s.usual?.kick?.length && s.usual?.snare?.length).sort((a: any, b: any) => b.levels.drums * b.bars - a.levels.drums * a.bars)[0]?.usual ?? { kick: [0, 8], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14] };

const scenes: any[] = [], plan: Plan = [];
for (const [index, s] of A.sections.entries()) {
  const chords = agreed(s), next = A.sections[index + 1], heard = s.parts.guitar ?? s.parts.piano ?? s.parts.other ?? [];
  const own = rhythm(heard, .4), bassRhythm = [...new Set([0, ...rhythm(s.parts.bass ?? [], .45)])].sort((a, b) => a - b), strum = [...new Set([0, ...(own.length >= 2 ? own : [0, 3, 6, 8, 10, 14])])].sort((a, b) => a - b);
  let usual = s.usual ?? {}; if (s.levels.drums >= .5 && !(usual.kick?.length && usual.snare?.length)) usual = main;
  const drumsOn = s.levels.drums >= .25 && Object.values(usual).some((x: any) => x?.length), hats = (usual.hat?.length ?? 0) >= 5 ? [0, 2, 4, 6, 8, 10, 12, 14] : usual.hat ?? [];
  const lengths = (steps: number[], st: number, cap: number) => Math.max(1, Math.min(cap, (steps.find(x => x > st) ?? 16) - st));
  const on = (steps: number[], a: string, b: string) => (a === b ? steps : [...new Set([...steps, 8])].sort((x, y) => x - y));
  let at = 0;
  for (const n of split(s.bars, steady(s.bar, s.bars) ? 8 : 4)) {
    const bars = Array.from({ length: n }, (_, i) => at + i), bar = s.bar + at;
    const lanes: any = {
      1: bars.map(i => { const [a, b] = chords[i], steps = on(bassRhythm, a, b); return steps.map((st): N => [st, root(st < 8 ? a : b, 1), lengths(steps, st, 4), st % 4 ? .74 : .9]); }),
      2: bars.map(i => { if (s.levels.guitar <= .15) return []; const [a, b] = chords[i], steps = on(strum, a, b); return steps.map((st): N => [st, guitar(st < 8 ? a : b), lengths(steps, st, 4), st % 4 ? .64 : .8]); }),
      3: bars.map(i => (Math.max(s.levels.piano, s.levels.other) > .3 ? (chords[i][0] === chords[i][1] ? [[0, close(chords[i][0], 3), 16, .5]] : [[0, close(chords[i][0], 3), 8, .5], [8, close(chords[i][1], 3), 8, .5]]) : [])),
    };
    const drums = bars.map(i => {
      if (!drumsOn) return {};
      const fill = i === s.bars - 1 && next && next.levels.drums >= .25 && s.bars >= 2, cut = (xs: number[]) => (fill ? xs.filter(st => st < 12) : xs);
      const hit: Record<string, Hit[]> = { kick: cut(tidy(usual.kick)).map(st => [st, .9]), snare: cut(tidy(usual.snare)).map(st => [st, .85]), closedHH: cut(hats).map(st => [st, st % 4 ? .42 : .55]) };
      if (fill) hit.snare.push([12, .5], [13, .6], [14, .72], [15, .85]);
      if (i === 0) hit.crash = [[0, .8]];
      return hit;
    });
    const id = `${s.id}-${at + 1}`; scenes.push({ id, name: `${s.guess} ${s.id.slice(1)}${s.bars > n ? ` (${at + 1})` : ''}`, color: s.sings ? 'blue' : 'green', bars: n, tempo: tempo(bar, n), lanes, drums });
    plan.push([id, ...(s.sings || s.levels.vocals > .1 ? [`@${bar}+${n}`] : [])] as any); at += n;
  }
}
export default {
  song: { id: 'regular', name: A.source.replace(/\.[a-z0-9]+$/i, '').replace(/^.* - /, ''), genre: 'Song', hint: '', tempo: tempo(A.sections[1]?.bar ?? 0, 4), kit: 'recorded', drumVolume: .8, level: .42,
    lanes: [
      { preset: 'builtin-bass-pro', name: 'Bass', sound: { gain: 1.5, inserts: { drive: .2 }, fxSends: { reverb: 0 } } },
      { preset: 'builtin-pluck', name: 'Guitar', sound: { gain: .9, pan: -.25, inserts: { drive: .45, tone: -.15 }, fxSends: { reverb: .2 } } },
      { preset: 'builtin-keys-organ', name: 'Keys', sound: { gain: .4, pan: .25, fxSends: { reverb: .3 } } },
    ],
    drums: { kick: { volume: .85 }, snare: { volume: .7 }, closedHH: { volume: .17, tone: .4 }, openHH: { volume: .11, tone: .4 }, crash: { volume: .22 } }, drumSends: { reverb: .15 },
    effects: { reverb: { enabled: true, kind: 'room', decay: 1.5, mix: .2 }, delay: { enabled: true, feedback: .3, mix: .15, sync: '1/8d' } }, scenes, order: [] },
  plans: { full: plan }, voice: { volume: .4, sends: { reverb: .8, delay: .12 } }, wetter: { reverb: 3, delay: 2 },
} as unknown as Mix;
