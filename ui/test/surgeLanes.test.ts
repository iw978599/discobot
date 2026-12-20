import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers/store.ts';
import { createMemoryLibrary } from '../src/services/projectLibrary.ts';
import { createBuiltInPresets } from '../src/services/builtInPresets.ts';
import { parseUserPresets } from '../src/studio/studioState.ts';
import type { Scene } from '../src/types.ts';

// Surge XT was taken out on 2026-12-20. What was saved with it must open as a sound of Discobot's own.
const PATCHES = ['punk-bass', 'clipped-stab', 'sine-sub', 'acid-line', 'sync-lead', 'supersaw', 'wide-pad', 'plucked-string', 'fm-bell'];
const open = async () => { const service = setup(); await service.openLibrary(createMemoryLibrary()); service.createLane(2); return service; };
const surge = (patch: unknown) => ({ engine: 'surge', surge: { patch, macros: [0.5, 0.3, 0, 0, 0, 0, 0, 0] } });

test('a project with lanes on Surge opens whole, each lane on the nearest sound, named for it', async () => {
  const service = await open();
  const presets = createBuiltInPresets();
  for (const patch of PATCHES) {
    const file = JSON.parse(JSON.stringify(service.exportProject()));
    const [lane, other] = file.project.synths;
    const before = structuredClone(other);
    lane.synthParams = { ...lane.synthParams, ...surge(patch), gain: 0.5, pan: -0.4, duck: 0.3, inserts: { drive: 0.2 }, fxSends: { ...lane.synthParams.fxSends, reverb: 0.7 } };
    lane.name = 'My Lane';
    lane.pattern.steps[0] = { ...lane.pattern.steps[0], active: true, note: 'C3' };
    // The patch's knobs were automated, and so was the lane's own level.
    lane.pattern.automation = { surgeMacro1: lane.pattern.steps.map(() => 0.5), pan: lane.pattern.steps.map(() => 0.1) };
    const made = await open(), result = await made.importProject(file);
    assert.deepEqual([result.ok, result.ok && result.repaired], [true, false], `${patch}: nothing is reported damaged`);
    const [kept, next] = made.snapshot().synths, preset = presets.find(entry => entry.name === kept.preset)!;
    assert.ok(preset, `${patch} is called ${kept.preset}`);
    assert.equal(kept.synthModelId, preset.modelId);
    assert.equal(kept.synthParams.engine, preset.params.engine);
    assert.deepEqual(kept.synthParams.filter, preset.params.filter, `${patch}: the sound is the preset's`);
    assert.equal('surge' in kept.synthParams, false);
    assert.deepEqual([kept.synthParams.pan, kept.synthParams.duck, kept.synthParams.inserts, kept.synthParams.fxSends.reverb], [-0.4, 0.3, { drive: 0.2 }, 0.7], 'and the mix is the lane\'s');
    assert.ok(kept.synthParams.gain > 0 && kept.synthParams.gain <= 2);
    assert.deepEqual([kept.name, kept.pattern.steps[0].note], ['My Lane', 'C3']);
    assert.deepEqual(Object.keys(kept.pattern.automation ?? {}), ['pan'], 'the patch\'s own knobs are gone');
    assert.deepEqual([next.synthModelId, next.preset, next.synthParams.gain], [before.synthModelId, before.preset, before.synthParams.gain], 'a lane without Surge is as it was');
    // Saved and opened again, it changes no further.
    const again = await open();
    await again.importProject(JSON.parse(JSON.stringify(made.exportProject())));
    assert.deepEqual(again.snapshot().synths[0].synthParams, kept.synthParams);
  }
});

test('so does a scene\'s own sound, a patch nobody knows, and a preset of one\'s own', async () => {
  const service = await open();
  const file = JSON.parse(JSON.stringify(service.exportProject()));
  const { synthParams, synthModelId, synthModelParams } = structuredClone(file.project.synths[0]);
  file.project.scenes.push({ ...structuredClone(file.project.scenes[0]), id: 'second', name: 'Second', sounds: { 1: { synthParams: { ...synthParams, ...surge('supersaw') }, synthModelId, synthModelParams } } });
  file.project.synths[1].synthParams = { ...file.project.synths[1].synthParams, ...surge({ not: 'a patch' }) };
  const made = await open();
  assert.equal((await made.importProject(file)).ok, true);
  const second = (made.getScenes().scenes as Scene[]).find(scene => scene.name === 'Second')!;
  assert.equal(second.sounds![1].preset, 'Super Saw');
  assert.equal(made.snapshot().synths[1].preset, 'Pro Bass');

  const [mine] = parseUserPresets([{ id: 'mine', name: 'My Bell', params: { ...synthParams, ...surge('fm-bell') }, modelId: 'generic' }]);
  assert.deepEqual([mine.name, mine.modelId, mine.params.engine], ['My Bell', 'dx7', 'fm']);
});

test('someone in a live session on an older version cannot put a lane back on it', async () => {
  const service = await open();
  service.setSynthParams(1, surge('acid-line') as never);
  assert.notEqual(service.snapshot().synths[0].synthParams.engine, 'surge');
});
