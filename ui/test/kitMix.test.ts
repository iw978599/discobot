import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers/store.ts';
import { LocalProjectService } from '../src/services/localService.ts';
import { createMemoryLibrary } from '../src/services/projectLibrary.ts';
import { heardDrums, heardLanes, kitMixOf } from '../src/services/kitMix.ts';
import { applySceneMutes, audibleLanes, guestBarGains, sceneDrumState, songBars } from '../src/services/songPlayback.ts';
import { drumHeard, drumsMuted, drumsSound, laneHeard } from '../src/services/unitActivity.ts';
import { trackHeard, type AudioTrack } from '../src/services/audioTracks.ts';
import { renderTrackTakes } from '../src/services/trackRender.ts';
import { drumHits } from '../src/services/wavExport.ts';
import { drumsPlaying, lanesPlaying, liveSceneOf } from '../src/services/deskSong.ts';
import type { Scene } from '../src/types.ts';

// The whole kit's own mute and solo (services/kitMix.ts), asked for by the owner on 2026-12-20.
const MUTED = { muted: true, solo: false }, SOLO = { muted: false, solo: true };
const open = async () => { const service = setup(); await service.openLibrary(createMemoryLibrary()); return service; };

test('the kit\'s mute and solo are the open scene\'s, and leave each drum\'s own as they were', async () => {
  const service = await open();
  service.setDrumMix('snare', { muted: true });
  assert.equal('drumKitMix' in service.snapshot(), false, 'nothing is stored until it is used');
  assert.deepEqual(service.setDrumKitMix({ muted: true }), { ok: true, value: MUTED });
  assert.deepEqual([service.snapshot().drumState.kick.muted, service.snapshot().drumState.snare.muted], [false, true]);

  // Another scene has its own, and each is there again when its scene is opened.
  const first = service.getScenes().currentSceneId;
  service.createScene({});
  service.setDrumKitMix({ muted: false, solo: true });
  assert.deepEqual(service.snapshot().drumKitMix, SOLO);
  service.selectScene(first);
  assert.deepEqual(service.snapshot().drumKitMix, MUTED);
  assert.deepEqual((service.getScenes().scenes as Scene[]).map(scene => scene.mutes!.kit), [MUTED, SOLO]);

  // Edits made in one turn are one undo step, so this one is made in another.
  await new Promise(resolve => setTimeout(resolve));
  service.setDrumKitMix({ muted: false });
  assert.equal('drumKitMix' in service.snapshot(), false, 'and it is gone again once neither');
  service.undo();
  assert.deepEqual(service.snapshot().drumKitMix, MUTED);
  service.redo();
  assert.equal('drumKitMix' in service.snapshot(), false, 'undo and redo take the key away too');
});

test('it goes with a project file, and a file without it opens as it always did', async () => {
  const service = await open();
  const plain = JSON.stringify(service.exportProject());
  assert.ok(!plain.includes('drumKitMix') && !plain.includes('"kit"'));
  service.setDrumKitMix({ solo: true });
  const file = JSON.parse(JSON.stringify(service.exportProject()));
  const other = await open();
  assert.equal((await other.importProject(file)).ok, true);
  assert.deepEqual(other.snapshot().drumKitMix, SOLO);
  file.project.drumKitMix = { muted: 'yes', solo: 1 };
  file.project.scenes[0].mutes.kit = 'loud';
  const result = await other.importProject(file);
  assert.deepEqual([result.ok, 'drumKitMix' in other.snapshot(), (other.getScenes().scenes as Scene[])[0].mutes!.kit], [true, false, undefined], 'anything else is neither');
  assert.equal(kitMixOf({ muted: false, solo: false }), undefined);
});

test('muted, no drum is heard; soloed, only the drums and whatever is soloed itself', async () => {
  const service: LocalProjectService = await open();
  service.setDrumStep('kick', 0, true);
  const drums = service.snapshot().drumState;
  assert.deepEqual([drumHeard(drums, 'kick'), drumHeard(drums, 'kick', MUTED), drumHeard(drums, 'kick', SOLO)], [true, false, true]);
  assert.deepEqual([drumsMuted(drums), drumsMuted(drums, MUTED), drumsSound(drums, 0), drumsSound(drums, 0, MUTED)], [false, true, true, false]);
  assert.equal(heardDrums(drums), drums, 'untouched while the kit is not muted');
  assert.ok(Object.values(heardDrums(drums, MUTED)).every(track => track.muted));

  const lanes = [{ id: 1 }, { id: 2, solo: true }, { id: 3, solo: true, muted: true }], plain = [{ id: 1 }, { id: 2 }];
  assert.deepEqual([...audibleLanes(null, plain, SOLO)], []);
  assert.deepEqual([...audibleLanes(null, lanes, SOLO)], [2], 'a lane soloed as well is heard with the kit');
  assert.deepEqual([laneHeard(plain, 1), laneHeard(plain, 1, SOLO), laneHeard(lanes, 2, SOLO), laneHeard(plain, 1, MUTED)], [true, false, true, true]);
  assert.deepEqual(heardLanes(plain, SOLO).map(lane => (lane as { muted?: boolean }).muted), [true, true]);

  const track = (more: Partial<AudioTrack>): AudioTrack => ({ id: 'a', name: 'A', volume: 0.8, clips: [], ...more });
  assert.deepEqual([trackHeard(track({}), [track({})], true), trackHeard(track({ solo: true }), [track({ solo: true })], true), trackHeard(track({}), [track({})])], [false, true, true]);
});

test('a song follows each scene\'s own kit: its lanes, drums, guests and audio tracks', async () => {
  const service = await open();
  service.setDrumStep('kick', 0, true);
  const state = service.snapshot(), lane = state.synths[0];
  service.writePattern(lane.synthId, lane.pattern.id, { ...lane.pattern, steps: lane.pattern.steps.map((step, index) => (index === 0 ? { ...step, active: true, note: 'C3' } : step)) });
  const [first] = service.getScenes().scenes as Scene[];
  const guestMix = { g: { volume: 0.6, muted: false } };
  const scene = (id: string, kit?: typeof SOLO): Scene => ({ ...first, id, guestMix, mutes: { ...first.mutes, ...(kit ? { kit } : {}) } });
  const scenes = [scene('a'), scene('b', SOLO), scene('c', MUTED)];
  const bars = songBars({ entries: scenes.map(entry => ({ sceneId: entry.id, repeats: 1 })), loop: false }, scenes);
  const played = applySceneMutes(bars, [{ id: lane.synthId }]);
  assert.deepEqual(played.map(bar => bar.lanes[lane.synthId].some(step => step.active)), [true, false, true]);
  const { drumState } = service.snapshot();
  assert.deepEqual(bars.map(bar => sceneDrumState(bar, drumState).kick.muted), [false, false, true]);
  const hits = drumHits({ tempo: 120, drumState, drumKitId: 'clean-analog', drumMasterVolume: 1, drumSwing: 0, bars: played }, 3);
  assert.deepEqual(hits.map(hit => hit.time), [0, 2], 'the export leaves out the kick of the bar where the kit is muted');
  const guest = { id: 'g', volume: 0.6, muted: false };
  assert.deepEqual(guestBarGains(bars, guest), [0.6, 0, 0.6]);
  assert.deepEqual(guestBarGains(bars, guest, true), [0.6, 0.6, 0.6], 'a guest the drums are heard through sounds on');

  const recording = { rate: 100, channels: [new Float32Array(100).fill(0.5)] };
  const track = (id: string, solo = false): AudioTrack => ({ id, name: id, volume: 0.8, ...(solo ? { solo } : {}), clips: [{ id: `${id}1`, sampleId: 's', at: 0, length: 1 }] }) as AudioTrack;
  const take = (which: AudioTrack, kitSolo?: boolean[]) => renderTrackTakes([which], new Map([['s', recording]]) as never, tick => tick / 100, 100, 100, kitSolo)[0];
  assert.equal(take(track('t')).gains, undefined);
  assert.deepEqual(take(track('t'), [false, true, false]).gains, [0.8, 0, 0.8]);
  assert.equal(take(track('t', true), [false, true, false]).gains, undefined, 'one soloed itself is heard throughout');

  // The desk's song view shows the same.
  const flags = [{ id: lane.synthId }];
  assert.deepEqual(scenes.map(entry => [lanesPlaying(entry, flags).size, drumsPlaying(entry, drumState)]), [[1, true], [0, true], [1, false]]);
  const live = liveSceneOf(scenes[0], service.snapshot().synths.map(entry => ({ id: entry.synthId, pattern: entry.pattern })), drumState, [], SOLO);
  assert.equal(lanesPlaying(live, flags).size, 0);
});
