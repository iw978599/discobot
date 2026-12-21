import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSynthParameters } from '@discobot/engine';
import { buildSampleSong, songEntryTick, withShares, type Placed, type SampleSong } from '../src/services/sampleSong.ts';
import { SAMPLE_SONGS } from '../src/services/sampleSongs.ts';
import { auxBuses } from '../src/services/auxSettings.ts';
import { STARTERS, starterDrums, starterPattern } from '../src/services/starters.ts';
import { createBuiltInPresets } from '../src/services/builtInPresets.ts';
import { LocalProjectService } from '../src/services/localService.ts';
import { createMemoryLibrary } from '../src/services/projectLibrary.ts';
import { DRUM_INSTRUMENTS } from '../src/services/drumKits.ts';
import { stepNotes } from '../src/services/noteScheduling.ts';
import { noteNameToMidi } from '../src/utils/midiExport.ts';
import { barSteps, sceneBars } from '../src/services/patternLength.ts';
import { songBars, songSeconds } from '../src/services/songPlayback.ts';
import { DRUM_PARAMS } from '../src/services/paramTargets.ts';
import type { DrumState, EffectsLoopState, Scene, SequencerStep } from '../src/types.ts';

const effectsLoop: EffectsLoopState = {
  enabled: true, returns: { synth: .8, drums: .7 }, drive: { enabled: true, amount: .2, tone: .6 },
  phaser: { enabled: false, rate: .5, depth: .4, feedback: .2, mix: .2 },
  delay: { enabled: true, time: .2, feedback: .3, mix: .3 }, reverb: { enabled: true, decay: 2, mix: .3 },
};
async function service() {
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
  } });
  const made = new LocalProjectService();
  made.initialize({
    synthParams: createDefaultSynthParameters(),
    drumState: Object.fromEntries(DRUM_INSTRUMENTS.map(instrument => [instrument, {
      steps: Array(16).fill(false), settings: { volume: .8, tone: .5, extra: .5, tune: 0, humanize: .35, pan: 0 }, muted: false, solo: false,
    }])) as DrumState,
    drumFx: { sends: { reverb: .2, delay: .1, drive: .1, phaser: 0, chorus: 0 }, returnLevel: .7 },
    effectsLoop,
  });
  await made.openLibrary(createMemoryLibrary());
  return made;
}
const played = (steps: SequencerStep[]) => steps.flatMap(step => stepNotes(step));

const build = (made: LocalProjectService, song: SampleSong) => buildSampleSong(made.exportProject(), createBuiltInPresets(), song);

const FIRST = SAMPLE_SONGS[0];

test('Halcyon Gate opens as a new project of its own: trance in F sharp minor on five named lanes, with its loop, tempos and envelopes', async () => {
  const made = await service();
  const before = made.snapshot().projectId;
  const file = build(made, FIRST);
  assert.ok(file);
  const opened = await made.importProject(file);
  assert.deepEqual([opened.ok, opened.ok && opened.repaired], [true, false], 'it is a sound project: nothing in it had to be repaired');
  const state = made.snapshot();
  assert.notEqual(state.projectId, before, 'the project that was open is left as it was');
  assert.equal(state.name, 'Halcyon Gate');
  assert.equal(state.tempo, 138);
  assert.deepEqual(state.synths.map(lane => lane.name), ['Rolling Bass', 'Twelve Pluck', 'Gate Pad', 'Supersaw Theme', 'Riser']);

  const scenes = made.getScenes().scenes as Scene[];
  const named = (name: string) => scenes.find(scene => scene.name === name)!;
  assert.deepEqual(scenes.map(scene => scene.name), ['Intro', 'Groove', 'Lift', 'Breakdown', 'Build', 'Climax', 'Outro']);
  // F sharp minor, and a tone higher, G sharp minor, from the climax on.
  const LOW = new Set(['F#', 'G#', 'A', 'B', 'C#', 'D', 'E']), HIGH = new Set(['G#', 'A#', 'B', 'C#', 'D#', 'E', 'F#']);
  for (const scene of scenes) {
    const notes = [1, 2, 3, 4, 5].flatMap(lane => played(scene.lanes[lane] ?? []));
    assert.ok(notes.length > 0 && notes.every(note => (['Climax', 'Outro'].includes(scene.name) ? HIGH : LOW).has(note.replace(/\d+$/, ''))), `${scene.name} is in its key`);
  }
  const [bass, , , lead] = state.synths;
  assert.ok(bass.synthParams.duck! > 0, 'the bass is pushed down by every kick');
  assert.equal(lead.preset, 'Super Saw', 'the theme is a supersaw');
  for (const name of ['Intro', 'Groove', 'Climax']) assert.equal(named(name).laneLoops?.[2], 12, `${name}: the pluck goes round every twelve steps`);
  assert.deepEqual([named('Build').tempo, named('Build').tempoTo], [138, 140], 'the build speeds up');
  assert.equal(named('Breakdown').drums.kick.steps.some(Boolean), false, 'and the breakdown has no kick');
  assert.deepEqual(state.songAutomation?.map(envelope => envelope.target), ['lane:4:cutoff', 'fx:chorus.mix']);
});

test('every sample song opens sound and whole: its time signatures, sounds, swing, effects, percussion and automation all kept', async () => {
  const sounds = createBuiltInPresets();
  assert.ok(SAMPLE_SONGS.length >= 5 && new Set(SAMPLE_SONGS.map(song => song.id)).size === SAMPLE_SONGS.length);
  assert.ok(new Set(SAMPLE_SONGS.flatMap(song => song.scenes.map(scene => scene.signature ?? '4/4'))).size >= 4, 'they are in many time signatures');
  for (const song of SAMPLE_SONGS) {
    const made = await service();
    const opened = await made.importProject(build(made, song));
    assert.deepEqual([opened.ok, opened.ok && opened.repaired], [true, false], `${song.name} opens with nothing repaired`);
    const state = made.snapshot(), scenes = made.getScenes().scenes as Scene[], lanes = song.lanes.map((_, index) => index + 1);
    assert.equal(state.name, song.name);
    assert.deepEqual(state.synths.map(lane => lane.synthId), lanes, `${song.name} has its lanes`);
    assert.equal(state.tempo, song.tempo);
    assert.equal(state.drumSwing, song.drumSwing ?? 0);
    assert.equal(state.selectedDrumKitId, song.kit);
    assert.deepEqual(scenes.map(scene => scene.id), song.scenes.map(scene => scene.id));
    for (const [index, spec] of withShares(song.scenes).entries()) {
      const scene = scenes[index], per = barSteps(spec.signature), length = spec.bars * per;
      assert.equal(scene.signature ?? '4/4', spec.signature ?? '4/4', `${song.name}: ${spec.name}`);
      assert.equal(sceneBars(scene), spec.bars, `${song.name}: ${spec.name} bars`);
      assert.equal(scene.tempo, spec.tempo, `${song.name}: ${spec.name} tempo`);
      const laneLength = (lane: number) => (spec.laneBars?.[lane] ?? spec.bars) * per;
      for (const lane of lanes) {
        assert.equal(scene.lanes[lane].length, laneLength(lane), `${song.name}: ${spec.name} lane ${lane}`);
        assert.ok(played(scene.lanes[lane]).every(note => noteNameToMidi(note) !== null));
        // A note never runs past the end of its lane.
        scene.lanes[lane].forEach((step, at) => assert.ok(!step.active || at + (step.length ?? 1) <= laneLength(lane), `${song.name}: ${spec.name} lane ${lane} step ${at}`));
        assert.equal(scene.mutes?.lanes?.[lane]?.muted, Boolean(spec.mutes?.lanes?.includes(lane)), `${song.name}: ${spec.name} lane ${lane} mute`);
      }
      for (const instrument of DRUM_INSTRUMENTS) {
        assert.equal(scene.drums[instrument].steps.length, length);
        assert.equal(scene.mutes?.drums?.[instrument]?.muted, Boolean(spec.mutes?.drums?.includes(instrument)), `${song.name}: ${spec.name} ${instrument} mute`);
      }
      for (const [lane, automation] of Object.entries(spec.automation ?? {})) {
        assert.deepEqual(Object.keys(scene.laneAutomation?.[Number(lane)] ?? {}).sort(), Object.keys(automation!).sort(), `${song.name}: ${spec.name} keeps its automation`);
        for (const values of Object.values(automation!)) assert.equal(values.length, laneLength(Number(lane)));
      }
      // Drum automation is kept as written: a value or nothing for every step of the drum grid, inside its
      // knob's range, so that the store had nothing to cut, clamp or drop.
      for (const [instrument, settings] of Object.entries(spec.drumAutomation ?? {})) {
        for (const [key, values] of Object.entries(settings!)) {
          assert.equal(values!.length, length, `${song.name}: ${spec.name} ${instrument} ${key} has a value for every step`);
          assert.ok(values!.some(value => value !== null), `${song.name}: ${spec.name} ${instrument} ${key} has a value somewhere`);
          assert.ok(values!.every(value => value === null || (value >= DRUM_PARAMS[key].min && value <= DRUM_PARAMS[key].max)), `${song.name}: ${spec.name} ${instrument} ${key} is in its range`);
        }
        assert.deepEqual(scene.drums[instrument as 'kick'].stepAutomation, settings, `${song.name}: ${spec.name} keeps its ${instrument} automation`);
      }
      for (const instrument of DRUM_INSTRUMENTS) if (!spec.drumAutomation?.[instrument]) assert.equal(scene.drums[instrument].stepAutomation, undefined, `${song.name}: ${spec.name} ${instrument} has none`);
      const sounding = lanes.some(lane => played(scene.lanes[lane]).length > 0) || DRUM_INSTRUMENTS.some(instrument => scene.drums[instrument].steps.some(Boolean));
      assert.ok(sounding, `${song.name}: ${spec.name} plays something`);
    }
    assert.ok(song.order.every(([id]) => song.scenes.some(scene => scene.id === id)));
    state.synths.forEach((lane, index) => {
      const spec = song.lanes[index], sound = sounds.find(entry => entry.id === spec.preset)!;
      assert.ok(sound, `${song.name}: ${spec.preset}`);
      assert.equal(lane.synthModelId, sound.modelId);
      assert.equal(Boolean(lane.swing), Boolean(spec.swing));
      assert.equal(lane.name, spec.name, `${song.name}: lane ${index + 1} is called what the song calls it`);
      assert.ok(spec.name, `${song.name}: lane ${index + 1} has a name`);
      assert.ok(lane.synthModelId !== 'generic' || lane.preset, `${song.name}: lane ${index + 1} is a model or says its preset, never Generic`);
      const sends = (spec.sound?.fxSends ?? {}) as Record<string, number>;
      for (const [key, value] of Object.entries(sends)) assert.equal((lane.synthParams.fxSends as unknown as Record<string, number>)[key], value, `${song.name}: ${spec.preset} ${key}`);
    });
    for (const [instrument, settings] of Object.entries(song.drums ?? {})) {
      const kept = state.drumState[instrument as 'kick'].settings as unknown as Record<string, unknown>;
      for (const [key, value] of Object.entries(settings!)) assert.equal(kept[key], value, `${song.name}: ${instrument} ${key}`);
    }
    const aux = (song.effects as { aux?: unknown[] } | undefined)?.aux;
    if (aux) assert.deepEqual(auxBuses(state.effectsLoop.aux), aux, `${song.name} keeps its aux buses`);
  }
});

// docs/SCENE_SOUNDS_PLAN.md: the owner asked on 2026-10-27 for the songs to change instruments
// between scenes, and for a couple to play a guest whose settings change with the scenes.
test('every sample song changes a lane\'s instrument in a scene of its own, and each is the preset named, with no lane saying Generic', async () => {
  const sounds = createBuiltInPresets();
  for (const song of SAMPLE_SONGS) {
    assert.ok(song.scenes.some(scene => scene.sounds && Object.keys(scene.sounds).length), `${song.name} changes an instrument somewhere`);
    const made = await service();
    assert.equal((await made.importProject(build(made, song))).ok, true);
    const scenes = made.getScenes().scenes as Scene[];
    for (const [index, spec] of song.scenes.entries()) {
      for (const [lane, own] of Object.entries(spec.sounds ?? {})) {
        const preset = sounds.find(sound => sound.id === own!.preset)!;
        const kept = scenes[index].sounds?.[Number(lane)];
        assert.ok(kept, `${song.name}: ${spec.name} keeps lane ${lane}'s own sound`);
        assert.equal(kept.preset, preset.name);
        assert.notEqual(kept.synthModelId === 'generic' && !kept.preset, true);
      }
      // A lane without one in this scene plays its shared sound there.
      for (const lane of song.lanes.map((_, at) => at + 1)) if (!spec.sounds?.[lane]) assert.equal(scenes[index].sounds?.[lane], undefined);
    }
    // The open scene's own sounds are on the lanes, with the shared ones kept aside.
    const open = song.scenes[0].sounds ?? {};
    for (const lane of made.snapshot().synths) assert.equal(Boolean(lane.shared), Boolean(open[lane.synthId]));
  }
});

test('every sample song moves a drum by automation in at least one scene, and the open scene has it on the drums', async () => {
  for (const song of SAMPLE_SONGS) {
    assert.ok(song.scenes.some(scene => Object.keys(scene.drumAutomation ?? {}).length > 0), `${song.name} has drum automation`);
    const made = await service();
    assert.equal((await made.importProject(build(made, song))).ok, true);
    const open = song.scenes[0], state = made.snapshot();
    for (const instrument of DRUM_INSTRUMENTS) assert.deepEqual(state.drumState[instrument].stepAutomation, open.drumAutomation?.[instrument], `${song.name}: ${instrument} in the open scene`);
  }
});

test('five songs play a guest instrument, offered by name, whose settings and level change from scene to scene', async () => {
  const { FEATURED_GUESTS } = await import('../src/services/guests.ts');
  const withGuests = SAMPLE_SONGS.filter(song => song.guests?.length);
  assert.deepEqual(withGuests.map(song => song.id), ['glass-arithmetic', 'copper-meridian', 'the-sky-opens', 'cathedral', 'silver-satellite']);
  for (const song of withGuests) {
    const made = await service();
    assert.deepEqual((await made.importProject(build(made, song))).ok, true);
    const { guests } = made.snapshot(), scenes = made.getScenes().scenes as Scene[];
    assert.equal(guests.length, song.guests!.length);
    for (const guest of guests) {
      assert.ok(FEATURED_GUESTS.some(featured => featured.url === guest.url && featured.name === guest.name), `${guest.name} is one of the guests offered by name`);
      assert.ok(scenes.every(scene => scene.guestMix?.[guest.id]), 'every scene says its level and mute');
      const heard = scenes.filter(scene => !scene.guestMix![guest.id].muted);
      assert.ok(heard.length >= 2 && heard.length < scenes.length, `${song.name}: ${guest.name} is heard in some scenes and not others`);
      const settings = new Set(heard.map(scene => JSON.stringify(scene.guests?.[guest.id])));
      assert.equal(settings.size, heard.length, 'with other settings in each');
      assert.ok(heard.every(scene => scene.guests?.[guest.id] !== undefined));
    }
  }
});

test('every sample song plays all five lanes and lasts at least two minutes', async () => {
  for (const song of SAMPLE_SONGS) {
    const made = await service();
    await made.importProject(build(made, song));
    const state = made.snapshot(), scenes = made.getScenes().scenes as Scene[];
    const byId = (id: string) => scenes.find(scene => scene.id === id)!;
    assert.equal(state.synths.length, 5, `${song.name} has five lanes`);
    const heard = song.order.map(([id]) => byId(id));
    for (const lane of [1, 2, 3, 4, 5]) assert.ok(heard.some(scene => played(scene.lanes[lane]).length > 0 && !scene.mutes?.lanes?.[lane]?.muted), `${song.name} plays lane ${lane}`);
    const seconds = songSeconds(state.song, id => sceneBars(byId(id)), song.tempo, id => byId(id).signature ?? '4/4', id => byId(id));
    assert.ok(seconds >= 120, `${song.name} lasts two minutes: ${Math.round(seconds)} seconds`);
  }
});

// The owner heard the songs as much the same in key (2026-12-21): six of the eleven shared one with another.
test('no two sample songs are in the same key', () => {
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const keys: Record<string, [tonic: string, third: 'major' | 'minor']> = {
    'halcyon-gate': ['F#', 'minor'], 'velvet-filter': ['B', 'minor'], 'rubber-chicken': ['D#', 'major'], 'harbour-static': ['F', 'minor'], 'paper-clicks': ['E', 'major'],
    'seven-corners': ['D', 'major'], 'concrete-canopy': ['G', 'minor'], 'glass-arithmetic': ['C', 'minor'], 'copper-meridian': ['E', 'minor'], 'the-sky-opens': ['D', 'minor'],
    cathedral: ['A', 'minor'], 'silver-satellite': ['C#', 'minor'],
  };
  assert.deepEqual(SAMPLE_SONGS.map(song => song.id).sort(), Object.keys(keys).sort(), 'every song says its key here');
  assert.equal(new Set(Object.values(keys).map(key => key.join(' '))).size, SAMPLE_SONGS.length, 'and each has its own');
  // Two songs go up for their last chorus: their keys are the ones they are in until then.
  const raised = ['gate-climax', 'gate-outro', 'chicken-up', 'chicken-roost'];
  for (const song of SAMPLE_SONGS) {
    // How long each note sounds in the song: its key note and the fifth above are among the most heard, and its own third more than the other.
    const heard = new Map<string, number>(), scenes = withShares(song.scenes);
    for (const [id, repeats] of song.order.filter(([entry]) => !raised.includes(entry))) for (const lane of Object.values(scenes.find(scene => scene.id === id)!.lanes)) for (const [, notes, length = 1] of lane!.flat()) {
      for (const note of [notes].flat()) { const name = note.replace(/\d+$/, ''); heard.set(name, (heard.get(name) ?? 0) + length * repeats); }
    }
    const [tonic, mode] = keys[song.id], above = (semitones: number) => heard.get(NAMES[(NAMES.indexOf(tonic) + semitones) % 12]) ?? 0;
    const most = [...heard.values()].sort((a, b) => b - a);
    assert.ok(above(0) + above(7) >= most[2], `${song.name}: ${tonic} is its key note`);
    assert.ok(mode === 'minor' ? above(3) > above(4) : above(4) > above(3), `${song.name} is ${mode}`);
  }
});

test('the jungle song chops its break: repeats, ghost notes left to chance, and snares pitched by automation', async () => {
  const song = SAMPLE_SONGS.find(entry => entry.id === 'concrete-canopy')!;
  const made = await service();
  await made.importProject(build(made, song));
  const { snare } = (made.getScenes().scenes as Scene[]).find(scene => scene.id === 'canopy-roots')!.drums;
  const bar = (index: number) => JSON.stringify(snare.steps.slice(index * 16, index * 16 + 16));
  assert.ok(new Set([0, 1, 2, 3, 4, 5, 6, 7].map(bar)).size >= 4, 'the bars are cut differently');
  assert.ok(snare.stepRatchets?.some(count => count === 4), 'some hits rush into repeats');
  assert.ok(snare.stepProbabilities?.some(chance => chance < 1), 'the ghost notes come and go');
  assert.ok(new Set(snare.stepAutomation?.tune?.filter(value => value !== null)).size >= 4, 'the snares move in pitch');
});

test('the math rock song loops its guitars at lengths the bar does not divide by', async () => {
  const song = SAMPLE_SONGS.find(entry => entry.id === 'seven-corners')!;
  const made = await service();
  await made.importProject(build(made, song));
  const scenes = made.getScenes().scenes as Scene[];
  assert.deepEqual(scenes.map(scene => scene.signature), ['7/8', '7/8', '5/4', '7/8', undefined, '7/8']);
  assert.deepEqual(scenes[1].laneLoops, { 2: 10, 3: 12 }, 'ten and twelve against a bar of fourteen');
});

test('the epic lasts fifteen minutes on four guests, and Axis Stack has the drums for the storm alone', async () => {
  const song = SAMPLE_SONGS.find(entry => entry.id === 'the-sky-opens')!;
  const made = await service();
  assert.equal((await made.importProject(build(made, song))).ok, true);
  const state = made.snapshot(), scenes = made.getScenes().scenes as Scene[], byId = (id: string) => scenes.find(scene => scene.id === id)!;
  const seconds = songSeconds(state.song, id => sceneBars(byId(id)), song.tempo, id => byId(id).signature ?? '4/4', id => byId(id));
  assert.ok(Math.abs(seconds - 900) < 5, `fifteen minutes: ${Math.round(seconds)} seconds`);
  assert.deepEqual(state.guests.map(guest => guest.name).sort(), ['Axis Stack', 'Choir', 'Discobot Rack', 'Logic Rhythm']);
  const axis = state.guests.find(guest => guest.name === 'Axis Stack')!.id, choir = state.guests.find(guest => guest.name === 'Choir')!.id;
  const has = (scene: Scene) => (scene.guests![axis] as { source: { mode: string } }).source.mode === 'discobot';
  const drums = (scene: Scene) => Object.values(scene.drums).some(track => track!.steps.some(Boolean));
  assert.ok(scenes.every(scene => scene.guests?.[axis]), 'every scene says whether it has them, so playing from anywhere is right');
  for (const scene of scenes) assert.equal(!scene.guestMix![axis].muted, has(scene), `${scene.name}: heard exactly while it has the drums`);
  const played = song.order.map(([id]) => byId(id)), from = played.findIndex(has), to = played.findLastIndex(has);
  assert.ok(played.slice(from, to + 1).every(has), 'it has them once, from Silence to the Stairs');
  assert.deepEqual([played[from].name, drums(played[from]), played[to + 1].name, drums(played[to + 1])], ['Silence', false, 'Held Breath', false], 'taken and given back where no drum plays');
  // Its drive lifts what is quiet many times over, so the pad is never moved up it.
  for (const scene of scenes.filter(has)) {
    const grit = (scene.guests![axis] as { sets: Array<{ restY: number; loop: { pts: number[][] } | null }> }).sets[1];
    assert.ok(grit.restY === 0 && (grit.loop?.pts ?? []).every(([, x, y]) => y === 0 && x <= 0.5), `${scene.name}: the drums come back no louder than they went`);
  }
  // The theme in D minor until the sky opens, and in D after it.
  const mode = (scene: Scene) => (scene.guests?.[choir] as { controls: { modeSelect: string } } | undefined)?.controls.modeSelect;
  const opens = played.findIndex(scene => scene.name === 'The Sky Opens');
  assert.deepEqual([...new Set(played.slice(0, opens).map(mode).filter(Boolean))], ['minor']);
  assert.deepEqual([...new Set(played.slice(opens).map(mode).filter(Boolean))], ['major']);
});

test('the Berlin school song has Discobot Rack play its bass and hear its choir, on one patch whose knobs alone change', async () => {
  const song = SAMPLE_SONGS.find(entry => entry.id === 'copper-meridian')!;
  const made = await service();
  assert.equal((await made.importProject(build(made, song))).ok, true);
  const rack = made.snapshot().guests[0], scenes = made.getScenes().scenes as Scene[];
  assert.equal(rack.name, 'Discobot Rack');
  interface Patch { version: number; modules: Array<{ id: string; type: string; knobs: Record<string, number>; data?: { steps: Array<{ volts: number }> } }>; cables: Array<{ id: string; from: { module: string; jack: string }; to: { module: string; jack: string } }> }
  const heard = scenes.filter(scene => !scene.guestMix![rack.id].muted), patches = heard.map(scene => scene.guests![rack.id] as unknown as Patch);
  const shape = (patch: Patch) => JSON.stringify([patch.modules.map(({ id, type }) => [id, type]), patch.cables]);
  for (const patch of patches) {
    assert.equal(patch.version, 1);
    assert.equal(shape(patch), shape(patches[0]), 'the same modules and cables, so the rack carries on from scene to scene');
    const ids = patch.modules.map(module => module.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const { from, to } of patch.cables) assert.ok(ids.includes(from.module) && ids.includes(to.module), `${from.module} to ${to.module}`);
    assert.equal(new Set(patch.cables.map(({ to }) => `${to.module}.${to.jack}`)).size, patch.cables.length, 'one cable to an input');
    // Lanes are counted from 0 there, and its modes are Play and Listen.
    assert.deepEqual(patch.modules.filter(module => module.type === 'discobot-lane').map(module => [module.knobs.lane, module.knobs.mode]), [[0, 0], [2, 1]]);
    for (const { volts } of patch.modules.find(module => module.type === 'sequencer')!.data!.steps) assert.ok(volts >= -2 && volts <= 2, 'within the two octaves its sequencer reaches');
  }
  for (const scene of scenes) {
    assert.equal(scene.signature ?? '4/4', '4/4', 'its sequencer counts sixteen steps on through every scene');
    if (scene.guestMix![rack.id].muted) assert.equal(played(scene.lanes[1]).length, 0, 'the lane it plays rests while it is switched off');
  }
});

test('the IDM song gives its drums to Axis Stack on its Grit set, with a gesture loop in beats in each scene that holds drums', async () => {
  const song = SAMPLE_SONGS.find(entry => entry.id === 'glass-arithmetic')!;
  const made = await service();
  assert.equal((await made.importProject(build(made, song))).ok, true);
  const { guests } = made.snapshot(), scenes = made.getScenes().scenes as Scene[];
  assert.deepEqual(guests.map(guest => guest.name), ['Axis Stack']);
  const axis = guests[0].id;
  for (const scene of scenes) {
    const heard = !scene.guestMix![axis].muted, withDrums = DRUM_INSTRUMENTS.some(instrument => scene.drums[instrument].steps.some(Boolean));
    assert.equal(heard, withDrums, `${scene.name}: Axis Stack holds the drums wherever there are drums, and is muted in the break`);
    if (!heard) continue;
    const state = scene.guests![axis] as { v: number; cur: number; source: { mode: string; id: string }; gate: string; sets: Array<{ name: string; loopOn: boolean; loop: { unit: string; len: number; pts: number[][] } | null }> };
    assert.equal(state.v, 1);
    assert.equal(state.cur, 1, 'the Grit set');
    assert.deepEqual([state.source.mode, state.source.id, state.gate], ['discobot', 'drums', 'latch']);
    assert.deepEqual(state.sets.map(set => set.name), ['Bend', 'Grit', 'Space', 'Chop']);
    const loop = state.sets[1].loop, grit = state.sets[1] as unknown as { restX: number; restY: number };
    assert.ok(grit.restY === 0 && grit.restX <= 0.5 && (loop?.pts ?? []).every(([, x, y]) => y === 0 && x <= 0.5), `${scene.name}: the drums come back no louder than they went`);
    assert.ok(loop || state.sets[1].loopOn === false, `${scene.name}: Grit has a gesture loop or rests`);
    if (loop) {
      assert.equal(state.sets[1].loopOn, true);
      assert.equal(loop.unit, 'beat');
      assert.ok(loop.pts.every(([time, x, y]) => time >= 0 && time <= loop.len && x >= 0 && x <= 1 && y >= 0 && y <= 1), `${scene.name}: the gesture is on the pad`);
      assert.ok(loop.pts.some(([, x, y]) => x > 0 || y > 0));
    }
    assert.ok(JSON.stringify(state).length < 10_000, 'a small state');
  }
  assert.ok(scenes.filter(scene => !scene.guestMix![axis].muted).length >= 5);
  assert.equal(guests[0].state !== undefined && (guests[0].state as { cur: number }).cur, 1, 'and the first scene sets it on the guest');
});

test('the space disco song is five minutes long, counting its slower countdown, and shows off scene tempos, mutes, chance and a shorter lane', async () => {
  const song = SAMPLE_SONGS.find(entry => entry.id === 'silver-satellite')!;
  const made = await service();
  const opened = await made.importProject(build(made, song));
  assert.deepEqual([opened.ok, opened.ok && opened.repaired], [true, false]);
  const state = made.snapshot(), scenes = made.getScenes().scenes as Scene[];
  assert.deepEqual(state.synths.map(lane => lane.name), ['Octave Bass', 'Starship Arp', 'String Machine', 'Magic Lead', 'Clav']);
  const byId = (id: string) => scenes.find(scene => scene.id === id)!;
  const seconds = songSeconds(state.song, id => sceneBars(byId(id)), song.tempo, id => byId(id).signature ?? '4/4', id => byId(id));
  assert.equal(Math.round(seconds), 300, 'five minutes');
  assert.equal(scenes[0].tempo, 96, 'the countdown at its own tempo');
  const starfield = byId('satellite-starfield');
  assert.deepEqual([starfield.mutes?.lanes?.[1]?.muted, starfield.mutes?.lanes?.[2]?.muted, starfield.mutes?.drums?.kick?.muted], [true, true, true], 'the break is the groove with parts muted');
  assert.ok(played(starfield.lanes[1]).length > 0 && starfield.drums.kick.steps.some(Boolean), 'and their notes are still there');
  assert.equal(byId('satellite-orbit').mutes?.lanes?.[1]?.muted, false, 'and the next scene unmutes them');
  assert.equal(starfield.laneBars?.[4], 2, 'the lead goes round in two bars under eight');
  assert.ok(byId('satellite-orbit').drums.closedHH.stepProbabilities?.some(chance => chance < 1), 'hats left to chance');
});

// The newer features a song can be written with, each kept by the store exactly as written: a lane loop, a part
// shared between scenes, ramps, effects automation, an added drum row and envelopes along the song.
test('a song can loop a lane, share a part, ramp its automation, move the effects, add a drum row and lay envelopes along the song', async () => {
  const bar = (notes: string): Placed[][] => [[[0, notes, 4, 0.8], [8, notes, 4, 0.7]]];
  const song: SampleSong = {
    id: 'format', name: 'Format', genre: 'Test', hint: 'Test', tempo: 120, kit: SAMPLE_SONGS[0].kit, lanes: SAMPLE_SONGS[0].lanes, level: 0.5,
    rows: { extra1: { percType: 'shaker', volume: 0.6 } },
    envelopes: [{ target: 'fx:delay.mix', points: [[0, 0, 0.1], [1, 1, 0.6], [2, 0, 0.2]] }, { target: 'lane:2:level', points: [[0, 0, 1], [2, 0, 0.5]] }],
    scenes: [
      { id: 'one', name: 'One', color: 'red', bars: 1, loops: { 1: 12 }, shares: { 2: 'hook' },
        lanes: { 1: bar('C2'), 2: bar('E4'), 3: bar('G4'), 4: bar('C5'), 5: bar('C3') },
        automation: { 2: { cutoff: [...Array(8).fill(800), ...Array(8).fill(4000)] } }, ramps: { 2: ['cutoff'] },
        fx: { 'delay.mix': Array.from({ length: 16 }, (_, step) => (step % 4 ? null : step / 16)) }, fxRamps: ['delay.mix'],
        drumAutomation: { kick: { volume: Array.from({ length: 16 }, (_, step) => (step === 0 ? 1 : step === 15 ? 0.4 : null)) } }, drumRamps: { kick: ['volume'] },
        drums: [{ kick: [0, 8], extra1: [2, 6, [10, 0.5], 14] }] },
      { id: 'two', name: 'Two', color: 'blue', bars: 2, shares: { 2: 'hook' }, lanes: { 1: [...bar('D2'), ...bar('D2')] }, mutes: { drums: ['extra1'] },
        drums: [{ extra1: [0] }, { kick: [0] }] },
    ],
    order: [['one', 2], ['two', 1]],
  };
  const made = await service();
  assert.equal((await made.importProject(build(made, song))).ok, true);
  const state = made.snapshot(), scenes = made.getScenes().scenes as Scene[];
  const [one, two] = scenes;
  assert.equal(state.synths[0].pattern.loop, 12, 'the open scene\'s lane loops after twelve steps');
  assert.deepEqual(one.laneLoops, { 1: 12 });
  assert.deepEqual(state.synths[1].pattern.automationRamps, ['cutoff']);
  assert.deepEqual(one.fxAutomation?.['delay.mix'], song.scenes[0].fx!['delay.mix']);
  assert.deepEqual(one.fxAutomationRamps, ['delay.mix']);
  assert.deepEqual(state.drumState.kick.stepAutomationRamps, ['volume']);
  // The second scene takes the shared part from the first: its notes, length, automation and ramps.
  assert.equal(one.links?.[2], two.links?.[2]);
  assert.deepEqual(two.lanes[2], one.lanes[2]);
  assert.deepEqual(two.laneAutomation?.[2], one.laneAutomation?.[2]);
  assert.deepEqual(two.laneAutomationRamps?.[2], ['cutoff']);
  assert.equal(two.lanes[1].length, 32, 'a part not shared is its own');
  // The added row plays the shaker, in both scenes, muted in the second.
  assert.equal(state.drumState.extra1?.settings.percType, 'shaker');
  assert.deepEqual(state.drumState.extra1?.steps.map((on, step) => (on ? step : -1)).filter(step => step >= 0), [2, 6, 10, 14]);
  assert.equal(state.drumState.extra1?.stepVelocities?.[10], 0.5);
  assert.equal(two.drums.extra1?.steps[0], true);
  assert.equal(two.mutes?.drums?.extra1?.muted, true);
  // Envelopes are placed by entry and bar: the second entry begins after two passes of a one-bar scene.
  const envelopes = made.snapshot().songAutomation!;
  assert.deepEqual(envelopes[0].points, [{ tick: 0, value: 0.1 }, { tick: 96, value: 0.6 }, { tick: 128, value: 0.2 }]);
  assert.deepEqual(envelopes[1].points.map(point => point.value), [0.5, 0.25], 'a lane\'s level is at the song\'s level');
  assert.equal(songEntryTick(song, 3), 128, 'one past the last entry is the end');
});

test('a sample song is made from whatever project is open, and from nothing if that is not a project', async () => {
  const made = await service();
  made.removeLane(3);
  made.removeLane(2);
  made.setDrumMix('kick', { muted: true });
  const opened = await made.importProject(build(made, FIRST));
  assert.equal(opened.ok, true);
  assert.equal(made.snapshot().synths.length, 5, 'a project with one lane still gives a song of all its lanes');
  assert.equal(made.snapshot().drumState.kick.muted, false);
  for (const nothing of [null, {}, { project: {} }, { project: { synths: [] } }]) assert.equal(buildSampleSong(nothing, createBuiltInPresets(), FIRST), null);
  assert.equal(buildSampleSong(made.exportProject(), [], FIRST), null, 'and from nothing if a sound it needs is missing');
});

test('a starting beat has hits of different strengths, and the bass its own', () => {
  const drums = Object.fromEntries(DRUM_INSTRUMENTS.map(instrument => [instrument, { steps: Array(32).fill(false), settings: { volume: 0.8 } }])) as unknown as DrumState;
  for (const starter of STARTERS) {
    const beat = starterDrums(starter, drums);
    const strengths = new Set(DRUM_INSTRUMENTS.flatMap(instrument => beat[instrument].steps.flatMap((on, step) => (on ? [beat[instrument].stepVelocities![step]] : []))));
    assert.ok(strengths.size >= 3, `${starter.name} has loud, middling and quiet hits`);
    for (const instrument of DRUM_INSTRUMENTS) {
      const track = beat[instrument];
      assert.equal(track.stepVelocities!.length, 32);
      // Both bars are alike, a step with no hit is at full strength for when one is put there, and every strength is for a hit there is.
      track.steps.forEach((on, step) => {
        assert.equal(track.stepVelocities![step], track.stepVelocities![step % 16]);
        if (!on) assert.equal(track.stepVelocities![step], 1);
      });
      for (const step of Object.keys(starter.velocities?.[instrument] ?? {})) assert.ok(starter.drums[instrument]?.includes(Number(step)), `${starter.name}: ${instrument} step ${step} is a hit`);
    }
    const pattern = starterPattern(starter, { id: 'p', name: 'p', tempo: 120, steps: Array.from({ length: 16 }, () => ({ active: false, velocity: 1 })) });
    for (const entry of starter.bass) {
      assert.equal(pattern.steps[entry.step].velocity, entry.velocity ?? 1);
      assert.equal(Boolean(pattern.steps[entry.step].slide), Boolean(entry.slide));
    }
    assert.equal(new Set(starter.bass.map(entry => entry.step)).size, starter.bass.length, `${starter.name}: one bass note to a step`);
  }
});
