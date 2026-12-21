// A first regular version, made from analysis.json alone: build it with build.mts as `<this file> <work folder> <out> full`.
// Every section becomes scenes of 8, 4, 2 or 1 bars at its own tempo, with the singing as recorded. The bass and the
// drums are what was heard, bar by bar; the guitar plays the chords found, in the rhythm the guitar was heard to play;
// keys hold the chords where they were heard. Read it as a draft: copy it beside the analysis and clean what is wrong.
import type { Mix, Plan } from './build.mts';
import { readFileSync } from 'node:fs';

type N = [number, string | string[], number, number?];
const W = process.argv[3], A = JSON.parse(readFileSync(`${W}/analysis.json`, 'utf8')), STEPS = A.stepsPerBar as number, BEATS = A.beats as number;
if (STEPS !== 16) throw new Error(`regular.ts writes 4/4 only, and this is ${A.signature}`);
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], KINDS: Record<string, number[]> = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus4: [0, 5, 7], '5': [0, 7] };
const note = (pc: number, octave: number) => `${NAMES[pc % 12]}${octave + Math.floor(pc / 12)}`;
// A chord voiced as a guitar would: root, fifth, octave, and the third or seventh above, from E2 up.
const voice = (name: string): string[] => { const m = /^([A-G]#?)(.*)$/.exec(name)!, r = NAMES.indexOf(m[1]), k = KINDS[m[2]] ?? KINDS['']; const low = r >= 4 ? 2 : 3; return [note(r, low), note(r + 7, low), note(r + 12, low), ...k.slice(1).filter(x => x !== 7).map(x => note(r + 12 + x, low))]; };
const tempo = (bar: number, n: number) => +(240 * n / (A.bars[bar + n] - A.bars[bar])).toFixed(1);
const pieces = (n: number) => { const out: number[] = []; for (const p of [8, 4, 2, 1]) while (n >= p) { out.push(p); n -= p; } return out; };
const scenes: any[] = [], plan: Plan = [];
for (const s of A.sections) {
  let at = 0;
  for (const n of pieces(s.bars)) {
    const bars = Array.from({ length: n }, (_, i) => at + i), bar = s.bar + at, chords = bars.map(i => (s.chords[i] as string).split(' '));
    const guitar = s.parts.guitar ?? s.parts.piano ?? s.parts.other, heard = (i: number) => [...new Set(((guitar?.[i] ?? []) as N[]).map(x => x[0]))];
    const chordAt = (row: string[], step: number) => { let c = row[0]; for (let b = 0; b <= Math.floor(step / (STEPS / BEATS)); b++) if (row[b] !== '.') c = row[b]; return c; };
    const lanes: any = {
      // The bass as heard, its notes that do not fit the chord under them moved to that chord's root, and a root on every change.
      1: bars.map((i, k) => {
        const fit = (st: number, nt: string) => { const c = chordAt(chords[k], st), m = /^([A-G]#?)(.*)$/.exec(c)!, r = NAMES.indexOf(m[1]), pc = NAMES.indexOf(nt.slice(0, -1)); return (KINDS[m[2]] ?? KINDS['']).includes((pc - r + 12) % 12) ? nt : note(r, r >= 4 ? 1 : 2); };
        const out = ((s.parts.bass?.[i] ?? []) as N[]).map(([st, nt, len, v]): N => [st, fit(st, nt as string), Math.min(len, 8), v]);
        chords[k].forEach((c, b) => { if (c !== '.' && !out.some(n => Math.abs(n[0] - b * 4) <= 1)) { const m = /^([A-G]#?)/.exec(c)!, r = NAMES.indexOf(m[1]); out.push([b * 4, note(r, r >= 4 ? 1 : 2), 4, .9]); } });
        return out.sort((x, y) => x[0] - y[0]);
      }),
      // The guitar's own notes where they fit the chord under them (or are strong and in the section's notes), else the chord in its rhythm.
      2: bars.map((i, k) => {
        if (s.levels.guitar <= .15) return [];
        const own = ((guitar?.[i] ?? []) as N[]).filter(([st, nt, , v]) => { const c = chordAt(chords[k], st), m = /^([A-G]#?)(.*)$/.exec(c)!, pc = NAMES.indexOf((nt as string).slice(0, -1)), rel = (pc - NAMES.indexOf(m[1]) + 12) % 12; return (KINDS[m[2]] ?? KINDS['']).includes(rel) || (v! > .7 && (s.scale ?? A.scale).includes(NAMES[pc])); });
        const byStep = new Map<number, N[]>(); for (const n of own) byStep.set(n[0], [...(byStep.get(n[0]) ?? []), n]);
        return byStep.size >= 2 ? [...byStep.entries()].map(([st, ns]): N => [st, ns.slice(0, 4).map(n => n[1] as string), Math.max(1, Math.min(4, ...ns.map(n => n[2]))), Math.min(.95, Math.max(...ns.map(n => n[3]!)))])
          : (heard(i).length ? heard(i) : [0, 8]).map((st): N => [st, voice(chordAt(chords[k], st)), 2, st % 4 ? .7 : .85]);
      }),
      3: bars.map((_, k) => (Math.max(s.levels.piano, s.levels.other) > .3 ? chords[k].flatMap((c, b) => (c === '.' ? [] : [[b * 4, voice(c === '.' ? chords[k][0] : c).slice(1), 4 * (chords[k].slice(b + 1).findIndex(x => x !== '.') + 1 || BEATS - b), .55] as N])) : [])),
    };
    const drums = bars.map(i => Object.fromEntries(Object.entries(s.drums ?? {}).map(([d, list]: any) => [d === 'hat' ? 'closedHH' : d, list[i]])));
    const id = `${s.id}-${at + 1}`; scenes.push({ id, name: `${s.guess} ${s.id.slice(1)}${s.bars > n ? ` (${at + 1})` : ''}`, color: s.sings ? 'blue' : 'green', bars: n, tempo: tempo(bar, n), lanes, drums });
    plan.push([id, ...(s.sings || s.levels.vocals > .1 ? [`@${bar}+${n}`] : [])] as any); at += n;
  }
}
export default {
  song: { id: 'regular', name: A.source.replace(/\.[a-z0-9]+$/i, '').replace(/^.* - /, ''), genre: 'Song', hint: '', tempo: tempo(A.sections[1]?.bar ?? 0, 4), kit: 'recorded', drumVolume: .8, level: .42,
    lanes: [
      { preset: 'builtin-bass-pro', name: 'Bass', sound: { gain: 1.5, inserts: { drive: .2 }, fxSends: { reverb: 0 } } },
      { preset: 'builtin-pluck', name: 'Guitar', sound: { gain: .9, pan: -.25, inserts: { drive: .45, tone: -.15 }, fxSends: { reverb: .2 } } },
      { preset: 'builtin-keys-organ', name: 'Keys', sound: { gain: .45, pan: .25, fxSends: { reverb: .3 } } },
    ],
    drums: { kick: { volume: .85 }, snare: { volume: .7 }, closedHH: { volume: .17, tone: .4 }, openHH: { volume: .11, tone: .4 }, crash: { volume: .25 } }, drumSends: { reverb: .15 },
    effects: { reverb: { enabled: true, kind: 'room', decay: 1.5, mix: .2 }, delay: { enabled: true, feedback: .3, mix: .15, sync: '1/8d' } }, scenes, order: [] },
  plans: { full: plan }, voice: { volume: .4, sends: { reverb: .8, delay: .12 } }, wetter: { reverb: 3, delay: 2 },
} as unknown as Mix;
