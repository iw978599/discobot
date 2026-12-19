// How much work each part of each sample song is: every lane and the drums of every scene, rendered by the
// exporter's own functions at 48 kHz and timed, as a share of the time the music lasts (100% would take all of
// one processor core). Effects are the browser's and are not in it. The shares are this computer's: compare
// them with each other, not with a phone's. Run it with nothing else running, by hand:
//   node --import tsx scripts/cost-songs.mts            every song
//   node --import tsx scripts/cost-songs.mts cathedral   one song, by its id
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { SAMPLE_SONGS } from '../ui/src/services/sampleSongs.ts';
import { buildSampleSong } from '../ui/src/services/sampleSong.ts';
import { createBuiltInPresets } from '../ui/src/services/builtInPresets.ts';
import { renderDrums, renderSynthBars } from '../ui/src/services/wavExport.ts';
import { BUILT_IN_WAVES, KIT_RECORDINGS, PERC_TYPES, parseWaveBundle } from '../ui/src/services/builtInWaves.ts';
import { barSteps, sceneAsBars } from '../ui/src/services/patternLength.ts';
import { createMemoryLibrary } from '../ui/src/services/projectLibrary.ts';
import { SURGE_PATCHES } from '../ui/src/services/surgePatches.ts';
import { setup } from '../ui/test/helpers/store.ts';
import { CYMBAL_TYPES } from '../engine/src/index.ts';

const SR = 48000, BARS = 4, only = process.argv[2];
const surge = {
  module: await (createRequire(import.meta.url)('../surge/dist/surge-engine.js') as () => Promise<any>)(),
  patches: Object.fromEntries(SURGE_PATCHES.map(patch => [patch.id, new Uint8Array(readFileSync(new URL(`../ui/public/surge/patches/${patch.id}.fxp`, import.meta.url)))])),
};
const read = (path: string) => {
  const bytes = readFileSync(new URL(`../ui/public/${path}`, import.meta.url));
  return parseWaveBundle(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
};
const waves = new Map([...read('waves.bin'), ...BUILT_IN_WAVES.flatMap(wave => (wave.file ? [...read(wave.file)] : []))]);
const recordings: Record<string, { data: Float32Array; rate: number }> = {};
const keep = (name: string, id: string) => { const sample = waves.get(id); if (sample) recordings[name] = { data: sample.data, rate: sample.rate }; };
for (const kind of CYMBAL_TYPES) keep(kind, `cymbal-${kind}`);
for (const drum of KIT_RECORDINGS) keep(`kit-${drum}`, `kit-${drum}`);
for (const kind of PERC_TYPES) keep(`perc-${kind}`, `perc-${kind}`);

const service = setup();
await service.openLibrary(createMemoryLibrary());
const songs = SAMPLE_SONGS.filter(song => !only || song.id === only)
  .map(song => ({ song, project: (buildSampleSong(service.exportProject(), createBuiltInPresets(), song) as { project: any }).project }));

function cost(project: any, scene: any): { total: number; parts: Array<[string, number]> } {
  const bars = sceneAsBars(scene).slice(0, BARS), tempo = scene.tempo ?? project.tempo;
  const barSeconds = (barSteps(scene.signature) / 16) * 240 / tempo, seconds = barSeconds * bars.length, frames = Math.round(SR * seconds);
  const parts: Array<[string, number]> = [];
  const time = (name: string, work: () => void) => { const from = performance.now(); work(); parts.push([name, (performance.now() - from) / 10 / seconds]); };
  for (const lane of project.synths) {
    const steps = bars.map((bar: any) => bar.lanes[lane.synthId] ?? []);
    if (scene.mutes?.lanes?.[lane.synthId]?.muted || !steps.some((bar: any) => bar.some((step: any) => step.active))) continue;
    const own = scene.sounds?.[lane.synthId], params = own?.synthParams ?? lane.synthParams;
    const sample = params.engine === 'sample' && params.sample?.wave ? waves.get(params.sample.wave) ?? null : undefined;
    time(`${lane.name} (${own?.preset ?? lane.preset ?? lane.synthModelId}${params.engine === 'surge' ? ', Surge' : ''})`,
      () => { renderSynthBars(steps, params, tempo, frames, SR, barSeconds, sample, undefined, bars.map((bar: any) => bar.laneAutomation?.[lane.synthId]), 0, 16, [], { kit: surge, lane: lane.synthId }); });
  }
  time('Drums', () => { renderDrums({ tempo, drumState: project.drumState, drumKitId: project.selectedDrumKitId, drumMasterVolume: project.drumMasterVolume, drumSwing: project.drumSwing, bars, signature: scene.signature, drumCymbals: recordings }, frames, SR, bars.length, 240 / tempo); });
  return { total: parts.reduce((sum, [, share]) => sum + share, 0), parts };
}

// Twice through the first scene before anything counts, so that the code is compiled.
const [first] = songs;
cost(first.project, first.project.scenes[0]);
const before = cost(first.project, first.project.scenes[0]).total;
for (const { song, project } of songs) {
  for (const scene of project.scenes) {
    const { total, parts } = cost(project, scene);
    console.log(`${total.toFixed(1).padStart(5)}%  ${song.name} / ${scene.name}: ${parts.sort((a, b) => b[1] - a[1]).map(([name, share]) => `${name} ${share.toFixed(1)}`).join(' | ')}`);
  }
}
console.log(`The first scene, at the start and again at the end: ${before.toFixed(1)}% and ${cost(first.project, first.project.scenes[0]).total.toFixed(1)}%`);
