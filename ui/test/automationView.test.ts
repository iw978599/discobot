// Knobs that follow the automation (docs/PROJECT_AUTOMATION_PLAN.md, stage 4): what an automated knob shows is derived from
// the lane's playhead and its automation, only changes when that value does, and is nothing when stopped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { automatedValueSource, shownAutomated, type AutomationView } from '../src/services/automationView.ts';
import { playhead } from '../src/services/playhead.ts';
import type { Automation } from '../src/types.ts';

const row = (values: Record<number, number>) => Array.from({ length: 16 }, (_, step) => values[step] ?? null);
const automation: Automation = { cutoff: row({ 0: 200, 4: 2000 }) };
const view = (extra: Partial<AutomationView> = {}): AutomationView => ({ lane: 91, automation, ramps: undefined, perBar: 16, playing: true, ...extra });

test('a step shows its value, a step with none and a stopped lane show nothing (the knob\'s own)', () => {
  assert.equal(shownAutomated(view(), 'cutoff', 0), 200);
  assert.equal(shownAutomated(view(), 'cutoff', 4), 2000);
  assert.equal(shownAutomated(view(), 'cutoff', 2), null, 'no value: the sound\'s own plays');
  assert.equal(shownAutomated(view(), 'cutoff', -1), null, 'a count-in');
  assert.equal(shownAutomated(view({ playing: false }), 'cutoff', 0), null);
  assert.equal(shownAutomated(view(), 'pan', 0), null, 'a parameter that is not automated');
  assert.equal(shownAutomated(null, 'cutoff', 0), null);
});

test('a ramped parameter shows the glide at the step heard', () => {
  assert.equal(shownAutomated(view({ ramps: ['cutoff'] }), 'cutoff', 2), 1100);
});

test('the source follows the playhead and is read only for its own lane', () => {
  const source = automatedValueSource(view(), 'cutoff');
  let calls = 0;
  const stop = source.subscribe(() => { calls++; });
  playhead.set(91, 4);
  assert.equal(source.get(), 2000);
  playhead.set(91, 0);
  assert.equal(source.get(), 200);
  assert.equal(calls, 2);
  playhead.set(92, 3);
  assert.equal(calls, 2, 'another lane does not wake it');
  stop();
  playhead.set(91, 1);
  assert.equal(calls, 2, 'and an unsubscribed one is not woken');
  assert.equal(source.get(), null);
  playhead.reset();
});

test('a knob that is not automated has a source that never subscribes and shows nothing', () => {
  const source = automatedValueSource(null, 'cutoff');
  assert.equal(source.get(), null);
  source.subscribe(() => { throw new Error('woken'); })();
  playhead.set(91, 4);
});
