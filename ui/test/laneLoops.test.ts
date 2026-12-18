// Patterns that are not whole bars (a lane's loop) and a part shared between scenes (roadmap features 4,
// plan item 29; docs/agents/editing.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loopOf, sceneAsBars } from '../src/services/patternLength.ts';
import { ok, setup } from './helpers/store.ts';

const noteAt = (steps: any[], index: number, note: string) => steps.map((step: any, at: number) => (at === index ? { ...step, active: true, note } : step));

test('a lane\'s loop is kept only while it is shorter than the lane, and 0 takes it away', () => {
  assert.equal(loopOf(12, 16), 12);
  for (const bad of [0, 16, 17, 2.5, -1, '12', null]) assert.equal(loopOf(bad, 16), undefined, String(bad));
  const service = setup();
  const lane = service.snapshot().synths[0];
  ok(service.writePattern(lane.synthId, lane.pattern.id, { loop: 12 }));
  assert.equal(service.snapshot().synths[0].pattern.loop, 12);
  ok(service.writePattern(lane.synthId, lane.pattern.id, { loop: 0 }));
  assert.equal('loop' in service.snapshot().synths[0].pattern, false);
  ok(service.writePattern(lane.synthId, lane.pattern.id, { loop: 99 }));
  assert.equal('loop' in service.snapshot().synths[0].pattern, false, 'longer than the lane is none');
});

test('a scene keeps each lane\'s loop, opening it gives it back, and a file from before has none', () => {
  const service = setup();
  const lane = service.snapshot().synths[0];
  ok(service.writePattern(lane.synthId, lane.pattern.id, { loop: 12 }));
  const first = service.openSceneId();
  ok(service.createScene({ empty: true }));
  assert.equal(service.getScenes().scenes[0].laneLoops?.[1], 12, 'the scene left keeps it');
  assert.equal('loop' in service.snapshot().synths[0].pattern, false, 'an empty scene has none');
  ok(service.selectScene(first));
  assert.equal(service.snapshot().synths[0].pattern.loop, 12, 'and opening it again gives it back');
  const file = service.exportProject() as { project: { scenes: Array<Record<string, any>> } };
  const read = service.readProjectFile(file);
  assert.ok(read.ok && read.project.scenes[0].laneLoops[1] === 12);
  const hostile = structuredClone(file);
  hostile.project.scenes[0].laneLoops = { 1: 'twelve', 2: 400 };
  const back = service.readProjectFile(hostile);
  assert.ok(back.ok && !('laneLoops' in back.project.scenes[0]));
  const old = structuredClone(file);
  delete old.project.scenes[0].laneLoops;
  const opened = service.readProjectFile(old);
  assert.ok(opened.ok && !('laneLoops' in opened.project.scenes[0]));
});

test('an export\'s bars of a looping lane go round the loop from the start of the pass, and a lane without one is cut as before', () => {
  const steps = Array.from({ length: 64 }, (_, index) => ({ active: true, note: `n${index}` }));
  const scene = { id: 's', name: 'S', lanes: { 1: steps, 2: steps }, laneBars: { 1: 4, 2: 4 }, laneLoops: { 1: 12 }, drums: {} as never };
  const bars = sceneAsBars(scene as never);
  assert.equal(bars.length, 4);
  // 12 steps against bars of 16: the second bar starts on the lane's fifth step, the fourth on its ninth.
  assert.deepEqual(bars.map(bar => (bar.lanes[1][0] as any).note), ['n0', 'n4', 'n8', 'n0']);
  assert.deepEqual(bars.map(bar => (bar.lanes[2][0] as any).note), ['n0', 'n16', 'n32', 'n48'], 'the other lane plays its bars');
  assert.equal((bars[0].lanes[1][12] as any).note, 'n0', 'round the loop inside a bar too');
});

test('a part shared between scenes: a copy of the scene shares it too, Copy to does not, and a file keeps it', () => {
  const service = setup();
  const lane = service.snapshot().synths[0];
  const first = service.openSceneId();
  ok(service.writePattern(lane.synthId, lane.pattern.id, { steps: noteAt(lane.pattern.steps, 1, 'C3') }));
  const second = (ok(service.createScene({ empty: true })) as { currentSceneId: string }).currentSceneId;
  ok(service.linkPart(first, 1));
  const link = service.getScenes().scenes[1].links?.[1];
  assert.ok(link);
  // A copy of the open scene shares what it shares.
  const third = (ok(service.createScene({})) as { currentSceneId: string }).currentSceneId;
  assert.equal(service.getScenes().scenes.find(scene => scene.id === third)?.links?.[1], link);
  const now = service.snapshot().synths[0];
  ok(service.writePattern(now.synthId, now.pattern.id, { steps: noteAt(now.pattern.steps, 6, 'E3') }));
  const scenes = service.getScenes().scenes;
  assert.deepEqual(scenes.map(scene => scene.lanes[1][6]?.note), ['E3', 'E3', 'E3'], 'an edit in one is made in all three');
  // Copy to puts a copy of its own there, no longer shared.
  ok(service.selectScene(second));
  ok(service.copyPartToScene(first, { synthId: 1 }));
  assert.equal(service.getScenes().scenes[0].links, undefined);
  const file = service.exportProject() as { project: { scenes: Array<Record<string, any>> } };
  const read = service.readProjectFile(file);
  assert.ok(read.ok && read.project.scenes[1].links[1] === link);
  const hostile = structuredClone(file);
  hostile.project.scenes[1].links = { 1: '<script>', 2: 5 };
  const back = service.readProjectFile(hostile);
  assert.ok(back.ok && !('links' in back.project.scenes[1]));
});
