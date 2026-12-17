// Ramps between steps (docs/PROJECT_AUTOMATION_PLAN.md, stage 2): the glide's arithmetic, what is stored and carried,
// that live playback and export send the same points, and that a project without ramps renders as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RAMP_POINTS, hasRamps, rampedValue, sanitizeRamps, withRamp } from '../src/services/automationRamps.ts';
import { AUTOMATABLE, automationAt, automationChange, rampAt, rampSubs, stepSends, stepVoiceParams } from '../src/services/automation.ts';
import { DRUM_AUTOMATABLE, hitSettings } from '../src/services/drumAutomation.ts';
import { FX_AUTOMATABLE, fxStepValues, fxTimeline } from '../src/services/fxAutomation.ts';
import { LANE_PARAMS, fromUnit } from '../src/services/paramTargets.ts';
import { barSteps, barTimes, sceneAsBars } from '../src/services/patternLength.ts';
import { sanitizePattern, sanitizeScenes } from '../src/services/projectSanitization.ts';
import { drumHits, renderSynthBars, sendTimeline } from '../src/services/wavExport.ts';
import { SynthCore } from '../../engine/src/synth/SynthCore.ts';
import { createDefaultSynthParameters, toVoiceParams } from '../../engine/src/synth/voiceParams.ts';
import { defaults, ok, setup } from './helpers/store.ts';
import type { Automation, DrumState, EffectsLoopState, Scene, SequencerStep, SynthParameters } from '../src/types.ts';

const SR = 44100;
const off = (): SequencerStep => ({ active: false, velocity: 0.7 });
const held = (count: number): SequencerStep[] => Array.from({ length: count }, (_, index) => (index === 0 ? { active: true, note: 'C2', velocity: 0.8, length: count } : off()));
const row = (count: number, values: Record<number, number>): Array<number | null> => Array.from({ length: count }, (_, step) => values[step] ?? null);
const saw = (): SynthParameters => {
  const sound = createDefaultSynthParameters();
  sound.oscillator.type = 'sawtooth';
  sound.filter = { ...sound.filter, type: 'lowpass', frequency: 400, q: 0.7, envAmount: 0 };
  sound.envelope = { attack: 0.001, decay: 0.05, sustain: 1, release: 0.01 };
  sound.effects.reverb.wet = 0; sound.effects.delay.wet = 0;
  return sound;
};
const close = (a: number | null, b: number, message = '') => assert.ok(a !== null && Math.abs(a - b) < 1e-9, `${message} ${a} is not ${b}`);

test('a ramp glides from a step with a value to the next in its bar, and holds where there is none to glide to', () => {
  const values = row(16, { 2: 0, 6: 1, 8: 0.5, 14: 0.2 });
  assert.equal(rampedValue(values, 0, 16), null, 'before the first value there is nothing: the sound\'s own');
  assert.equal(rampedValue(values, 1.9, 16), null);
  close(rampedValue(values, 2, 16), 0);
  close(rampedValue(values, 3, 16), 0.25);
  close(rampedValue(values, 4.5, 16), 0.625);
  close(rampedValue(values, 6, 16), 1);
  close(rampedValue(values, 7, 16), 0.75, 'a step with no value inside a glide is part of it');
  close(rampedValue(values, 8, 16), 0.5);
  close(rampedValue(values, 11, 16), 0.35);
  close(rampedValue(values, 14, 16), 0.2, 'the last value of the bar is held for its step');
  assert.equal(rampedValue(values, 14.5, 16), 0.2, 'a ramp with nothing after it is a held value');
  assert.equal(rampedValue(values, 15, 16), null, 'and the steps after it play the sound\'s own, as without a ramp');
  // A ramp does not cross a bar line: each bar is on its own, as an export cuts the pattern.
  const twoBars = row(32, { 12: 1, 20: 0 });
  assert.equal(rampedValue(twoBars, 12, 16), 1, 'the last value of its bar');
  assert.equal(rampedValue(twoBars, 14, 16), null);
  assert.equal(rampedValue(twoBars, 20, 16), 0);
  assert.equal(rampedValue(twoBars, 17, 16), null);
  assert.equal(rampedValue([], 3, 16), null);
  assert.equal(rampedValue([null, null], 0, 16), null);
});

test('a list of ramps keeps only what can be automated, once each, in order, and nothing is no list', () => {
  assert.deepEqual(sanitizeRamps(['pan', 'tune', 'tune', 'bogus', 3, 'humanize'], DRUM_AUTOMATABLE), ['tune', 'pan']);
  for (const bad of [undefined, null, 'tune', {}, [], ['bogus'], [1, 2]]) assert.equal(sanitizeRamps(bad, DRUM_AUTOMATABLE), undefined, JSON.stringify(bad));
  assert.deepEqual(withRamp(undefined, 'delay.mix', true, FX_AUTOMATABLE), ['delay.mix']);
  assert.deepEqual(withRamp(['delay.mix'], 'reverb.mix', true, FX_AUTOMATABLE), ['delay.mix', 'reverb.mix']);
  assert.deepEqual(withRamp(['delay.mix', 'reverb.mix'], 'delay.mix', false, FX_AUTOMATABLE), ['reverb.mix']);
  assert.equal(withRamp(['reverb.mix'], 'reverb.mix', false, FX_AUTOMATABLE), undefined, 'the last one takes the list away');
  assert.deepEqual(withRamp(['reverb.mix'], 'delay.time', true, FX_AUTOMATABLE), ['reverb.mix'], 'a key that cannot be automated changes nothing');
  assert.equal(hasRamps(['cutoff'], { cutoff: [null, null] }), false, 'a ramp with no values has nothing to glide between');
  assert.equal(hasRamps(['cutoff'], { cutoff: [null, 400] }), true);
  assert.equal(hasRamps(undefined, { cutoff: [400] }), false);
});

test('a pattern keeps its ramps only for parameters a lane can automate', () => {
  const pattern = sanitizePattern({ id: 'p', name: 'p', steps: held(16), automationRamps: ['resonance', 'cutoff', 'cutoff', 'duck', 'macro1', 9] }, 120)!;
  assert.deepEqual(pattern.automationRamps, ['cutoff', 'resonance'].sort((a, b) => AUTOMATABLE.indexOf(a) - AUTOMATABLE.indexOf(b)));
  assert.equal('automationRamps' in sanitizePattern({ id: 'p', name: 'p', steps: held(16), automationRamps: [] }, 120)!, false);
  assert.equal('automationRamps' in sanitizePattern({ id: 'p', name: 'p', steps: held(16) }, 120)!, false);
});

test('a ramped lane parameter is sent as the glide\'s points, and one that is not is sent as before', () => {
  const sound = saw(), tempo = 120;
  const automation: Automation = { cutoff: row(16, { 0: fromUnit(LANE_PARAMS.cutoff, 0.2), 4: fromUnit(LANE_PARAMS.cutoff, 0.8) }), level: row(16, { 0: 0.5 }) };
  const plain = stepVoiceParams(sound, automation, 2, tempo)!;
  assert.deepEqual(stepVoiceParams(sound, automation, 2, tempo, {}, rampAt(undefined, 16)), plain, 'no ramps: exactly as before');
  assert.deepEqual(stepVoiceParams(sound, automation, 2, tempo, {}, rampAt(['level'], 16, 3)), plain, 'a ramp on another parameter leaves this one held');
  const at0 = stepVoiceParams(sound, automation, 2, tempo, {}, rampAt(['cutoff'], 16, 0))!, at4 = stepVoiceParams(sound, automation, 2, tempo, {}, rampAt(['cutoff'], 16, 4))!;
  const cut = (params: Partial<ReturnType<typeof toVoiceParams>>) => params.filterFreq as number;
  assert.ok(cut(at0) > cut(plain), 'step 3 sits part of the way up the glide, not at the held value of the step before');
  assert.ok(cut(at4) > cut(at0));
  const to = (position: number) => automationAt(automation, Math.floor(position), rampAt(['cutoff'], 16, Math.round((position % 1) * RAMP_POINTS)))['cutoff'];
  close(to(2), (automation.cutoff[0]! + (automation.cutoff[4]! - automation.cutoff[0]!) * 0.5), 'half way between steps 1 and 5 is half way between their values');
  assert.deepEqual(rampSubs(['cutoff'], automation), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(rampSubs(['pan'], automation), [], 'a ramp on a parameter with no values sends nothing more');
  assert.deepEqual(rampSubs(undefined, automation), []);
});

test('an exported glide is what the live scheduler sends, point by point, and a project without ramps renders as before', () => {
  const sound = saw(), tempo = 120, barFrames = SR * 2;
  const pattern = held(16);
  const sweep: Automation = { cutoff: row(16, { 0: fromUnit(LANE_PARAMS.cutoff, 0.2), 4: fromUnit(LANE_PARAMS.cutoff, 0.9), 8: fromUnit(LANE_PARAMS.cutoff, 0.3) }) };
  const bars = [pattern, pattern];
  const render = (ramps?: Array<string[] | undefined>) => renderSynthBars(bars, sound, tempo, barFrames * 2, SR, 2, null, undefined, [sweep, undefined], 0, 16, [], undefined, ramps);
  const plain = renderSynthBars(bars, sound, tempo, barFrames * 2, SR, 2, null, undefined, [sweep, undefined]);
  assert.deepEqual(render(undefined)[0], plain[0], 'no ramps at all');
  assert.deepEqual(render([undefined, undefined])[0], plain[0]);
  assert.deepEqual(render([['pan'], ['cutoff']])[0], plain[0], 'a ramp on a parameter with no values, and one on a bar with no automation, change nothing');
  assert.notDeepEqual(render([['cutoff'], undefined])[0], plain[0], 'a ramp is heard');

  const sent: Array<[unknown, number]> = [];
  const setParams = SynthCore.prototype.setParams;
  SynthCore.prototype.setParams = function (update, time) { if (time !== undefined) sent.push([update, time]); return setParams.call(this, update, time); };
  try { render([['cutoff'], undefined]); } finally { SynthCore.prototype.setParams = setParams; }

  // The scheduler's order: at each step the step's start, then the points between it and the next, each at its own time.
  const stepSeconds = 0.125, live: Array<[unknown, number]> = [];
  let before: ReturnType<typeof stepVoiceParams> = null;
  const ramps = ['cutoff'];
  for (let step = 0; step < 32; step++) {
    const bar = step < 16 ? sweep : undefined, index = step % 16, subs = rampSubs(ramps, bar);
    for (const sub of [0, ...subs]) {
      const now = stepVoiceParams(sound, bar, index, tempo, {}, rampAt(bar ? ramps : undefined, 16, sub)), change = automationChange(before, now, toVoiceParams(sound, tempo));
      if (change) live.push([change, step * stepSeconds + sub * stepSeconds / RAMP_POINTS]);
      before = now;
    }
  }
  assert.deepEqual(sent, live);
  assert.ok(sent.length > 40, `the glide is sent as points: ${sent.length}`);
  const filter = sent.map(([update]) => (update as { filterFreq?: number }).filterFreq).filter((value): value is number => value !== undefined).slice(0, 14);
  for (let point = 1; point < 8; point++) assert.ok(filter[point] > filter[point - 1], `the cutoff climbs towards step 5 at point ${point}`);
});

test('a lane\'s sends glide too, in the same points the export puts on its timeline', () => {
  const sound = createDefaultSynthParameters();
  const steps = Array.from({ length: 4 }, off);
  const automation: Automation = { auxASend: [0, null, 1, null] };
  const times = [{ start: 0, duration: 2 }];
  const plain = sendTimeline([steps], sound, [automation], times);
  assert.deepEqual(sendTimeline([steps], sound, [automation], times, [], [undefined]), plain, 'no ramps: as before');
  assert.deepEqual(sendTimeline([steps], sound, [automation], times, [], [['cutoff']]), plain, 'a ramp on a voice parameter adds nothing to the sends');
  const ramped = sendTimeline([steps], sound, [automation], times, [], [['auxASend']]);
  assert.equal(ramped.length, 4 * RAMP_POINTS);
  ramped.forEach((entry, count) => {
    const step = Math.floor(count / RAMP_POINTS), sub = count % RAMP_POINTS;
    assert.ok(Math.abs(entry.time - (step + sub / RAMP_POINTS) * 0.5) < 1e-9);
    assert.deepEqual(entry.sends, stepSends(sound, automation, step, {}, rampAt(['auxASend'], 4, sub)));
  });
  assert.ok(Math.abs((ramped[2 * RAMP_POINTS].sends.auxA ?? 0) - 1) < 1e-9 && Math.abs((ramped[RAMP_POINTS].sends.auxA ?? 0) - 0.5) < 1e-9, 'step 3 holds 1 and step 2 is half way up to it');
});

test('a drum hit on a ramped setting takes the glide\'s value at its own time, live and in export', () => {
  const state = JSON.parse(JSON.stringify(defaults().drumState)) as DrumState;
  state.snare = { ...state.snare, steps: Array.from({ length: 16 }, (_, step) => step % 2 === 0), stepRatchets: Array.from({ length: 16 }, (_, step) => (step === 2 ? 2 : 1)), stepAutomation: { tune: row(16, { 0: -1, 4: 1 }), pan: row(16, { 0: 1 }) }, settings: { volume: 0.8, tone: 0.5, extra: 0.5, tune: 0, pan: 0 } };
  const arrangement = (ramps?: string[]) => ({ tempo: 120, drumState: { ...state, snare: { ...state.snare, ...(ramps ? { stepAutomationRamps: ramps } : {}) } }, drumKitId: 'clean-analog', drumMasterVolume: 1, drumSwing: 0 });
  const snare = (ramps?: string[]) => drumHits(arrangement(ramps), 1).filter(hit => hit.instrument === 'snare');
  assert.deepEqual(snare().map(hit => hit.settings.tune), [-1, 0, 0, 1, 0, 0, 0, 0, 0], 'held: a step with no value plays the drum\'s own');
  assert.deepEqual(snare(['pan']).map(hit => hit.settings.tune), snare().map(hit => hit.settings.tune), 'another setting\'s ramp leaves this held');
  const ramped = snare(['tune']);
  assert.equal(ramped.length, snare().length);
  const track = arrangement(['tune']).drumState.snare;
  // Each hit is asked for what the scheduler asks: the step, and where in it the hit falls.
  const expected = [0, 2, 2.5, 4, 6, 8, 10, 12, 14].map(position => hitSettings(track, Math.floor(position), undefined, { perBar: 16, offset: position % 1 }).tune);
  assert.deepEqual(ramped.map(hit => hit.settings.tune), expected);
  close(ramped[1].settings.tune, 0, 'step 3 is half way from step 1 to step 5');
  close(ramped[2].settings.tune, 0.25, 'the second of its two hits is half a step on');
  close(ramped[3].settings.tune, 1);
  assert.equal(ramped[4].settings.tune, 0, 'after the last value of the bar the drum plays its own');
  assert.equal(hitSettings(track, 1, undefined).tune, 0, 'without a place in the step a ramp is not read');
  assert.equal(hitSettings(track, 2, { tune: 0.9 }, { perBar: 16, offset: 0 }).tune, 0.9, 'a knob being recorded plays where it is');
});

test('a ramped effects knob has the glide\'s points on the export timeline, as the scheduler hands them to the engine', () => {
  const loop: EffectsLoopState = {
    enabled: true, returns: { synth: .8, drums: .7 }, drive: { enabled: true, amount: .2, tone: .6 },
    phaser: { enabled: true, rate: .5, depth: .4, feedback: .2, mix: .2 },
    delay: { enabled: true, time: .2, feedback: .3, mix: .3 }, reverb: { enabled: true, decay: 2, mix: .4 },
  };
  const perBar = 8, automation: Automation = { 'delay.mix': row(8, { 1: 0, 5: 1 }), 'reverb.mix': row(8, { 2: 0.5 }) };
  const times = [{ start: 4, duration: 2 }];
  const plain = fxTimeline([automation], [perBar], times, loop);
  assert.equal(plain.length, perBar);
  assert.deepEqual(fxTimeline([automation], [perBar], times, loop, [undefined]), plain, 'no ramps: as before');
  assert.deepEqual(fxTimeline([automation], [perBar], times, loop, [['eq.low']]), plain, 'a ramp on a knob with no values adds nothing');
  const ramped = fxTimeline([automation], [perBar], times, loop, [['delay.mix']]);
  assert.equal(ramped.length, perBar * RAMP_POINTS);
  ramped.forEach((entry, count) => {
    const step = Math.floor(count / RAMP_POINTS), sub = count % RAMP_POINTS;
    assert.ok(Math.abs(entry.time - (4 + (step + sub / RAMP_POINTS) * 0.25)) < 1e-9);
    assert.deepEqual(entry.values, fxStepValues(automation, step, loop, undefined, { keys: ['delay.mix'], perBar, sub }), `step ${step} point ${sub}`);
  });
  close(ramped[3 * RAMP_POINTS].values['delay.mix'], 0.5, 'step 4 is half way up from step 2 to step 6');
  assert.equal(ramped[0].values['delay.mix'], loop.delay.mix, 'before the first value, the project\'s own');
  assert.equal(ramped[2 * RAMP_POINTS + 3].values['reverb.mix'], 0.5, 'a knob that is not ramped is held through the step\'s points');
  assert.equal(ramped[3 * RAMP_POINTS].values['reverb.mix'], loop.reverb.mix);
  assert.equal(ramped[5 * RAMP_POINTS].values['delay.mix'], 1, 'the last value of the bar is held for its step');
  assert.equal(ramped[6 * RAMP_POINTS].values['delay.mix'], loop.delay.mix, 'and the steps after it are the project\'s own');
});

test('a ramp switched on is one undo step, taken off by undo and back by redo', () => {
  const service = setup();
  ok(service.setFxAutomationRamp('delay.mix', true));
  const open = () => service.snapshot().scenes.find((scene: Scene) => scene.id === service.snapshot().currentSceneId) as Scene;
  assert.deepEqual(open().fxAutomationRamps, ['delay.mix']);
  assert.ok(service.undo());
  assert.equal('fxAutomationRamps' in open(), false);
  assert.ok(service.redo());
  assert.deepEqual(open().fxAutomationRamps, ['delay.mix']);
  const drum = setup();
  ok(drum.setDrumAutomationRamp('kick', 'tune', true));
  assert.ok(drum.undo());
  assert.equal('stepAutomationRamps' in drum.snapshot().drumState.kick, false);
});

test('ramps are stored beside the automation, carried with the scene, cut with the bars, and absent in an older project', async () => {
  const service = setup();
  const lane = () => service.snapshot().synths.find((synth: any) => synth.synthId === 1);
  const open = () => service.snapshot().scenes.find((scene: Scene) => scene.id === service.snapshot().currentSceneId) as Scene;
  const file = () => JSON.parse(JSON.stringify(service.exportProject()));
  assert.ok(!JSON.stringify(file()).includes('Ramps'), 'a project that never ramped stores nothing');

  ok(service.writePattern(1, lane().pattern.id, { automation: { cutoff: row(16, { 0: 500, 8: 2000 }) }, automationRamps: ['cutoff', 'bogus'] as string[] }));
  ok(service.setDrumAutomation('snare', 'tune', [0, 8], [-1, 1]));
  ok(service.setDrumAutomationRamp('snare', 'tune', true));
  ok(service.setFxAutomation('delay.mix', [0, 8], [0, 1]));
  ok(service.setFxAutomationRamp('delay.mix', true));
  assert.deepEqual(lane().pattern.automationRamps, ['cutoff']);
  assert.deepEqual(service.snapshot().drumState.snare.stepAutomationRamps, ['tune']);
  assert.deepEqual(open().laneAutomationRamps, { 1: ['cutoff'] }, 'the open scene\'s slot has the lane\'s');
  assert.deepEqual(open().fxAutomationRamps, ['delay.mix']);
  assert.deepEqual(open().drums.snare.stepAutomationRamps, ['tune']);

  // Another scene is made from this one with its ramps; an empty one has none; the lane's own come back on opening.
  const first = service.snapshot().currentSceneId;
  ok(service.createScene({ empty: true }));
  assert.equal(lane().pattern.automationRamps, undefined, 'an empty scene has no ramps');
  ok(service.selectScene(first));
  assert.deepEqual(lane().pattern.automationRamps, ['cutoff'], 'opening the scene again brings them back');
  assert.deepEqual(service.snapshot().drumState.snare.stepAutomationRamps, ['tune']);

  // It travels in a project file, and a file from before it has none and is not damaged.
  const saved = file();
  const again = setup();
  assert.equal((await again.importProject(JSON.parse(JSON.stringify(saved)))).ok, true);
  assert.deepEqual(again.snapshot().synths[0].pattern.automationRamps, ['cutoff']);
  assert.deepEqual(again.snapshot().drumState.snare.stepAutomationRamps, ['tune']);
  assert.deepEqual(again.snapshot().scenes.find((scene: Scene) => scene.id === again.snapshot().currentSceneId).fxAutomationRamps, ['delay.mix']);
  const older = JSON.parse(JSON.stringify(saved));
  const strip = (value: any): any => {
    if (Array.isArray(value)) return value.map(strip);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([key]) => !/Ramps$/.test(key)).map(([key, inner]) => [key, strip(inner)]));
    return value;
  };
  const before = setup();
  assert.equal((await before.importProject(strip(older))).ok, true, 'a file from before ramps opens');
  assert.ok(!JSON.stringify(before.exportProject()).includes('Ramps'));

  // Hostile lists are bounded.
  const hostile = JSON.parse(JSON.stringify(saved));
  hostile.project.scenes[0].fxAutomationRamps = ['delay.time', 'delay.mix', 'delay.mix', 7, { a: 1 }];
  hostile.project.scenes[0].laneAutomationRamps = { 1: 'cutoff', 2: ['duck'], 9: ['cutoff'] };
  const sanitized = sanitizeScenes(hostile.project.scenes, defaults().drumState as DrumState, createDefaultSynthParameters())!;
  assert.deepEqual(sanitized[0].fxAutomationRamps, ['delay.mix']);
  assert.equal('laneAutomationRamps' in sanitized[0], false);

  // A scene is cut into bars with the ramps whole: they say which parameters, not where.
  const scene = service.snapshot().scenes[0] as Scene;
  const [bar] = sceneAsBars({ ...scene, laneBars: { 1: 1 } } as Scene);
  assert.deepEqual(bar.laneAutomationRamps, { 1: ['cutoff'] });
  assert.deepEqual(bar.fxAutomationRamps, ['delay.mix']);
  assert.deepEqual(bar.drums.snare.stepAutomationRamps, ['tune']);
  assert.ok(barSteps(undefined) === 16 && barTimes(['4/4'], 2).length === 1);
});
