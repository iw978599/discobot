// A mix module made into a project file, opened by the app's own store, and rendered dry with every part's level.
// From ui/: node --import tsx ../.claude/skills/remix-song/tools/build.mts <mix.ts> <work folder> <out without ending> [plan]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import type { SampleSong } from '../../../../ui/src/services/sampleSong.ts';
import { buildSampleSong } from '../../../../ui/src/services/sampleSong.ts';
import { createBuiltInPresets } from '../../../../ui/src/services/builtInPresets.ts';
import { renderDrums, renderSynthBars, encodeWav } from '../../../../ui/src/services/wavExport.ts';
import { BUILT_IN_WAVES, KIT_RECORDINGS, PERC_TYPES, parseWaveBundle } from '../../../../ui/src/services/builtInWaves.ts';
import { sceneAsBars } from '../../../../ui/src/services/patternLength.ts';
import { adoptSamples, toBase64 } from '../../../../ui/src/services/projectSamples.ts';
import { createMemoryLibrary } from '../../../../ui/src/services/projectLibrary.ts';
import { joinWords, readSpeechWav } from '../../../../ui/src/services/speech.ts';
import { createDefaultSynthParameters, findWords } from '../../../../engine/src/index.ts';
import { setup } from '../../../../ui/test/helpers/store.ts';

// A cut from lib-<tempo>.json: its name, the bar of the scene (from 0), how loud, the beat its first word lands on (as
// sung if left out), and whether it goes on the echo track.
export type Line = [name: string, bar: number, gain?: number, beat?: number, echo?: boolean];
// A scene, and what is sung in it: cuts, or a section of the recording with the singing untouched:
// its id in analysis.json, or '@bar+bars' (from 0) where the sections are not cut as the song is.
export type Plan = Array<[scene: string, sung?: Line[] | string]>;
export interface Mix {
  song: SampleSong; plans: Record<string, Plan>;
  voice?: { volume?: number; sends?: Record<string, number>; echo?: Record<string, number> };
  // the shared reverb and delay turned up this much, and every instrument's sends down as much, so the voice alone is wetter
  wetter?: { reverb: number; delay: number };
  // scenes in which a lane is the vocoder saying robot-<words>.json (speak.cjs), a word a note; the lane needs a `sounds` entry in that scene
  robots?: Record<string, { lane: number; words: string; gain: number }>;
}
const [, , module, W, out, which] = process.argv, SR = 44100, RATE = 32000;
const mix = (await import(pathToFileURL(resolve(module)).href)).default as Mix, plan = mix.plans[which ?? Object.keys(mix.plans)[0]]; if (!plan) throw new Error(`no plan ${which}`);
const used = new Set(plan.map(([id]) => id)), song: SampleSong = { ...mix.song, scenes: mix.song.scenes.filter(s => used.has(s.id)), order: plan.map(([id]) => [id, 1]) };
for (const id of used) if (!song.scenes.some(s => s.id === id)) throw new Error(`no scene ${id}`);
const made: any = setup(), service: any = made.openLibrary ? made : Object.values(made).find((x: any) => typeof x?.openLibrary === 'function'); await service.openLibrary(createMemoryLibrary());
const file: any = buildSampleSong(service.exportProject(), createBuiltInPresets(), song); if (!file) throw new Error('the song names a preset that does not exist');
const samples: any[] = [], clips: any[] = [], echoes: any[] = [], volume = mix.voice?.volume ?? .58, wrap = async (name: string, bytes: Uint8Array) => { const id = randomUUID(); samples.push({ id, name, type: 'audio/wav', data: await toBase64(bytes) }); return id; };
const wav = (path: string) => { const b = readFileSync(path); let at = 12; while (b.toString('latin1', at, at + 4) !== 'data') at += 8 + b.readUInt32LE(at + 4); const data = new Float32Array(b.readUInt32LE(at + 4) >> 1); for (let i = 0; i < data.length; i++) data[i] = b.readInt16LE(at + 8 + i * 2) / 32768; return { bytes: new Uint8Array(b), data }; };
const A = JSON.parse(readFileSync(`${W}/analysis.json`, 'utf8')), size = new Map(song.scenes.map(s => [s.id, { bars: s.bars, tempo: s.tempo ?? song.tempo, steps: ({ '3/4': 12, '6/8': 12, '5/4': 20, '7/8': 14, '12/8': 24 } as any)[s.signature ?? ''] ?? 16 }]));
const barOf = (id: string) => size.get(id)!.steps * 15 / size.get(id)!.tempo, seconds = plan.reduce((s, [id]) => s + size.get(id)!.bars * barOf(id), 0);
const sung = new Float32Array(Math.ceil((seconds + 8) * SR)), far = new Float32Array(sung.length); let tick = 0, time = 0;
// One clip starting on a whole tick at or before `exact` (ticks into the scene), the rest made up inside the recording so it sounds exactly in time.
const place = (id: string, exact: number, sampleId: string, data: Float32Array, offset: number, length: number, gain: number, echo: boolean, name: string, fades = [.005, .03], rate = RATE) => {
  const one = barOf(id) / (size.get(id)!.steps * 2), start = Math.max(-tick, Math.floor(exact + 1e-6)); let late = (start - exact) * one, from = offset + late, long = length - late;
  if (from < 0) { const more = Math.ceil(-from / one - 1e-6); return place(id, start + more, sampleId, data, from + more * one, long - more * one, gain, echo, name, fades, rate); }
  if (long < .02) return;
  (echo ? echoes : clips).push({ id: randomUUID(), sampleId, at: tick + start, offset: +from.toFixed(4), length: +long.toFixed(4), gain, fadeIn: fades[0], fadeOut: fades[1], name });
  const to = echo ? far : sung, w = Math.round((time + start * one) * SR); for (let k = 0; k < long * SR && w + k < to.length; k++) if (w + k >= 0) { const q = (from + k / SR) * rate, i = Math.floor(q), f = q - i; to[w + k] += ((data[i] ?? 0) * (1 - f) + (data[i + 1] ?? 0) * f) * volume * gain; }
};
let lib: any, take: any[] | undefined, envelope: Float32Array | undefined, every = 1;
const sectionOf =(what: string) => { const m = /^@(\d+)\+(\d+)$/.exec(what), s = m ? { bar: +m[1], bars: +m[2], start: A.bars[+m[1]], end: A.bars[Math.min(A.bars.length - 1, +m[1] + +m[2])] } : A.sections.find((x: any) => x.id === what); if (!s) throw new Error(`no section ${what}`); return s; };
// The singing as recorded is carried in stretches, and cut where it is quietest near each bar line (within 0.3 s), each
// piece placed by where it starts inside its own recorded bar: so a band without a click and the steady scenes stay
// together, and no cut falls inside a word. polish.py's cleaned singing is carried when it is there.
const loadTake = async () => {
  if (take) return;
  const all: Array<[number, number]> = []; for (const w of A.lyrics) { const last = all.at(-1); if (last && w.start - last[1] < 1.4) last[1] = w.end + .6; else all.push([Math.max(0, w.start - .5), w.end + .6]); }
  take = []; const all2: Array<[number, number]> = [], wanted = plan.flatMap(([, sings]) => (typeof sings === 'string' ? [sectionOf(sings)] : [])); for (const [a, z] of all) { if (!wanted.some((s: any) => a < s.end && z > s.start)) continue; all2.push([a, z]); }
  // A long song's singing is carried with a little less top, so that all of it fits.
  const long = all2.reduce((s, [a, z]) => s + z - a, 0), rate = long * RATE * 2 < 11.8e6 ? RATE : 24000, name = existsSync(`${W}/vocal-clean-${rate}.wav`) ? `vocal-clean-${rate}` : `vocal-${rate}`, stem = wav(`${W}/${name}.wav`).data;
  console.log(`singing from ${name}.wav`); const hop = rate / 100; envelope = new Float32Array(Math.ceil(stem.length / hop)); for (let i = 0; i < stem.length; i++) envelope[Math.floor(i / hop)] += stem[i] * stem[i];
  for (const [a, z] of all2) { const data = stem.slice(Math.round(a * rate), Math.round(z * rate)); take.push({ a, z, data, rate, id: await wrap(`Vocal ${take.length + 1}.wav`, new Uint8Array(encodeWav([data], rate))) }); }
};
const quiet = (t: number) => { let best = t, low = Infinity; for (let f = Math.round((t - .3) * 100); f <= Math.round((t + .3) * 100); f++) { const e = (envelope![f] ?? 0) * (1 + Math.abs(f / 100 - t)); if (f >= 0 && e < low) { low = e; best = f / 100; } } return best; };
const pieces = (what: string, bars: number) => {
  const section = sectionOf(what), n = Math.min(bars, section.bars), out: Array<{ r: any; from: number; to: number; at: number; bar: number }> = [];
  for (let b = 0; b < n; b += every) {
    const a = quiet(A.bars[section.bar + b]), z = quiet(A.bars[Math.min(A.bars.length - 1, section.bar + Math.min(b + every, n))]);
    for (const r of take!) { const from = Math.max(a, r.a), to = Math.min(z, r.z); if (to - from <= .05) continue; let j = section.bar + b; while (j > 0 && from < A.bars[j]) j--; while (j + 2 < A.bars.length && from >= A.bars[j + 1]) j++; out.push({ r, from, to, bar: b, at: j - section.bar + (from - A.bars[j]) / (A.bars[j + 1] - A.bars[j]) }); }
  }
  return out;
};
if (plan.some(([, what]) => typeof what === 'string')) {
  await loadTake(); const count = () => plan.reduce((s, [id, what]) => s + (typeof what === 'string' ? pieces(what, size.get(id)!.bars).length : 0), 0);
  while (count() > 120 && every < 8) every *= 2; if (every > 1) console.log(`the singing is cut every ${every} bars, to stay within 128 clips`);
}
for (const [id, what] of plan) {
  const { bars, steps, tempo } = size.get(id)!;
  if (Array.isArray(what)) {
    if (!lib) { const path = `${W}/lib-${song.tempo}`; const all = wav(`${path}.wav`).data, cuts = JSON.parse(readFileSync(`${path}.json`, 'utf8')), parts: Float32Array[] = [new Float32Array(RATE / 4)]; let end = RATE / 4;
      // Only the cuts this plan uses are carried, each with a quarter of a second of silence after it.
      for (const name of new Set(plan.flatMap(([, lines]) => (Array.isArray(lines) ? lines.map(line => line[0]) : [])))) { const cut = cuts[name]; if (!cut) throw new Error(`no cut ${name}`); const from = Math.round(cut.offset * RATE), piece = all.slice(from, from + Math.round(cut.length * RATE)); cut.offset = end / RATE; parts.push(piece, new Float32Array(RATE / 4)); end += piece.length + RATE / 4; }
      const data = new Float32Array(end); end = 0; for (const part of parts) { data.set(part, end); end += part.length; }
      lib = { data, cuts, id: await wrap('Vocal lines.wav', new Uint8Array(encodeWav([data], RATE))) }; }
    for (const [name, bar, gain = 1, beat, echo = false] of what) { const cut = lib.cuts[name]; if (!cut) throw new Error(`no cut ${name}`); place(id, (bar * 4 + (beat ?? cut.beat) - cut.mark * tempo / 60) * 8, lib.id, lib.data, cut.offset, cut.length, gain, echo, name); }
  } else if (what) {
    for (const p of pieces(what, bars)) place(id, p.at * steps * 2, p.r.id, p.r.data, p.from - p.r.a, p.to - p.from, 1, false, `${what} bar ${p.bar + 1}`, [.006, .006], p.r.rate);
  }
  tick += bars * steps * 2; time += bars * barOf(id);
}
if (clips.length > 128 || echoes.length > 128) throw new Error(`too many clips: ${clips.length} and ${echoes.length}, 128 a track`);
const sends = mix.voice?.sends ?? { delay: .3, reverb: .9 }, tracks = [{ id: randomUUID(), name: 'Vocal', volume, sends, clips }, { id: randomUUID(), name: 'Vocal echoes', volume, sends: mix.voice?.echo ?? { delay: .9, reverb: 1 }, clips: echoes }].filter(t => t.clips.length);
if (tracks.length) file.project.audioTracks = tracks;
if (mix.wetter) {
  const p = file.project, w = mix.wetter as any, down = (s: any) => { for (const k of ['reverb', 'delay']) if (s?.[k]) s[k] /= w[k]; };
  for (const k of ['reverb', 'delay']) p.effectsLoop[k].mix = Math.min(1, p.effectsLoop[k].mix * w[k]); down(p.drumFx?.sends); for (const s of p.synths) down(s.synthParams.fxSends); for (const s of p.scenes) for (const own of Object.values(s.sounds ?? {}) as any[]) down(own.synthParams.fxSends);
}
const speech = new Map<string, any>(), said = new Map<string, string>();
for (const scene of file.project.scenes) {
  const robot = mix.robots?.[scene.id]; if (!robot) continue; const own = scene.sounds?.[robot.lane]; if (!own) throw new Error(`${scene.id} needs a sound of its own on lane ${robot.lane}`);
  if (!said.has(robot.words)) { const { text, words } = JSON.parse(readFileSync(`${W}/robot-${robot.words}.json`, 'utf8')), j = joinWords(words.map((w: string) => readSpeechWav(new Uint8Array(Buffer.from(w, 'base64')))!))!, id = await wrap(`${text}.wav`, new Uint8Array(encodeWav([j.data], j.rate))); if (findWords(j.data, j.rate).length !== words.length) console.log('CHECK: the vocoder finds', findWords(j.data, j.rate).length, 'words in', text); said.set(robot.words, id); speech.set(id, j); }
  const p: any = createDefaultSynthParameters();
  own.synthParams = { ...p, engine: 'sample', gain: robot.gain, duck: .25, oscillator: { type: 'sawtooth', detune: -6, pulseWidth: .5 }, oscillator2: { enabled: true, type: 'sawtooth', semitones: 0, detune: 7, level: .8 }, mixer: { sub: .25, noise: .06, osc: 1, ring: 0 }, envelope: { attack: .005, decay: .1, sustain: 1, release: .1 }, filter: { ...p.filter, frequency: 18000, q: .7, envAmount: 0 }, fxSends: { ...p.fxSends, reverb: .2, delay: .2 }, sample: { id: said.get(robot.words), root: 60, loop: false, vocode: 'word' } };
}
if (samples.length) file.samples = samples;
const kept: any[] = [], adopted = await adoptSamples(JSON.parse(JSON.stringify(file)), { list: async () => kept, get: async (id: string) => kept.find(s => s.id === id), put: async (s: any) => { kept.push(s); } } as any), opened = await service.importProject(adopted.file as any), state: any = service.snapshot(), text = JSON.stringify(file);
const good = opened.ok && !(opened as any).repaired && !adopted.dropped && text.length < 20e6; writeFileSync(`${out}.json`, text);
console.log(good ? 'OPENS CLEANLY' : 'NOT RIGHT', `ok ${opened.ok} repaired ${(opened as any).repaired} recordings ${adopted.added} dropped ${adopted.dropped}, ${(text.length / 1e6).toFixed(1)} MB of 20 | ${state.name}, ${state.scenes.length} scenes, ${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}, ${clips.length} + ${echoes.length} clips`);

const read = (p: string) => { const b = readFileSync(`./public/${p}`); return parseWaveBundle(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const waves = new Map([...read('waves.bin'), ...BUILT_IN_WAVES.flatMap(w => (w.file && existsSync(`./public/${w.file}`) ? [...read(w.file)] : []))]), rec: any = {};
for (const [n, id] of [...KIT_RECORDINGS.map(d => [`kit-${d}`, `kit-${d}`]), ['crash', 'cymbal-crash'], ['ride', 'cymbal-ride'], ...PERC_TYPES.map(k => [`perc-${k}`, `perc-${k}`])]) { const w = waves.get(id); if (w) rec[n] = { data: w.data, rate: w.rate }; }
// Each scene once, however often the order plays it.
const scenes = new Map<string, Float32Array[]>(), stems = new Map<string, Map<string, Float32Array[]>>();
for (const id of used) {
  const scene = state.scenes.find((s: any) => s.id === id), b = sceneAsBars(scene), bar = barOf(id), tempo = size.get(id)!.tempo, frames = Math.round(SR * bar * b.length), sum = [new Float32Array(frames), new Float32Array(frames)], parts: string[] = [];
  const add = (name: string, o: Float32Array[]) => { let p = 0; for (let c = 0; c < 2; c++) for (let i = 0; i < frames; i++) { sum[c][i] += o[c][i]; p = Math.max(p, Math.abs(o[c][i])); } parts.push(`${name} ${p.toFixed(2)}`); if (process.env.STEMS) { if (!stems.has(name)) stems.set(name, new Map()); stems.get(name)!.set(id, o); } };
  for (const lane of state.synths) {
    const steps = b.map((x: any) => x.lanes[lane.synthId] ?? []); if (scene.mutes?.lanes?.[lane.synthId]?.muted || !steps.some((x: any) => x.some((s: any) => s.active))) continue;
    // The open scene's own sound is on the lane itself, and the shared one is kept aside.
    const p = scene.sounds?.[lane.synthId]?.synthParams ?? lane.shared?.synthParams ?? lane.shared ?? lane.synthParams, sample = p.engine === 'sample' && p.sample ? speech.get(p.sample.id) ?? waves.get(p.sample.wave) : undefined;
    const o = renderSynthBars(steps, p, tempo, frames, SR, bar, sample, undefined, b.map((x: any) => x.laneAutomation?.[lane.synthId])); add(p.sample?.vocode ? 'ROBOT' : lane.name + (p.engine === 'sample' && !sample ? ' (no recording found)' : ''), o); if (p.sample?.vocode) writeFileSync(`${out}-robot-${id}.wav`, Buffer.from(encodeWav(o as any, SR)));
  }
  if (Object.values(scene.drums).some((d: any) => d.steps.some(Boolean))) add('drums', renderDrums({ tempo, drumState: state.drumState, drumKitId: state.selectedDrumKitId, drumMasterVolume: state.drumMasterVolume, drumSwing: state.drumSwing, bars: b, signature: scene.signature, drumCymbals: rec } as any, frames, SR, b.length, bar));
  let p = 0; for (const c of sum) for (const x of c) p = Math.max(p, Math.abs(x)); console.log(scene.name.padEnd(18), 'peak', p.toFixed(2), '|', parts.join(' | ')); scenes.set(id, sum);
}
const n = Math.ceil(seconds * SR), L = new Float32Array(n), R = new Float32Array(n); time = 0; for (const [id] of plan) { const [l, r] = scenes.get(id)!, at = Math.round(time * SR); L.set(l.subarray(0, Math.min(l.length, n - at)), at); R.set(r.subarray(0, Math.min(r.length, n - at)), at); time += size.get(id)!.bars * barOf(id); }
// With STEMS set, each part laid out along the whole song as well, for mix.py.
for (const [name, byScene] of stems) { const l = new Float32Array(n), r = new Float32Array(n); time = 0; for (const [id] of plan) { const o = byScene.get(id), at = Math.round(time * SR); if (o) { l.set(o[0].subarray(0, Math.min(o[0].length, n - at)), at); r.set(o[1].subarray(0, Math.min(o[1].length, n - at)), at); } time += size.get(id)!.bars * barOf(id); } writeFileSync(`${out}-stem-${name.replace(/[^\w]+/g, '_')}.wav`, Buffer.from(encodeWav([l, r], SR))); }
writeFileSync(`${out}-dry.wav`, Buffer.from(encodeWav([L, R], SR))); writeFileSync(`${out}-voice.wav`, Buffer.from(encodeWav([sung.subarray(0, n), far.subarray(0, n)], SR))); process.exit(good ? 0 : 1);
