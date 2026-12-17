// The shared effects' automation (docs/PROJECT_AUTOMATION_PLAN.md, stage 1): its checks, the edits that move
// steps, what a step sets, that live playback and export agree, and that a project without any renders as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { DrumInstrument } from '@discobot/engine';
import { AudioEngine, NEAR_SILENT, fxGraphValue, reverbLevel } from '../src/hooks/browserAudio.ts';
import { DRUM_INSTRUMENTS } from '../src/services/drumKits.ts';
import {
  FX_AUTOMATABLE, FX_PARAMS, fitFxAutomation, fxOwnValue, fxStepValues, fxTimeline, resizeFxAutomationEachBar, sanitizeFxAutomation, splitFxAutomated, withFxAutomationValues, withoutFxAutomation,
} from '../src/services/fxAutomation.ts';
import { barSteps, barTimes, sceneAsBars } from '../src/services/patternLength.ts';
import { sanitizeScenes } from '../src/services/projectSanitization.ts';
import { type ExportArrangement, renderArrangement } from '../src/services/wavExport.ts';
import { LocalProjectService } from '../src/services/localService.ts';
import { defaults, ok, setup } from './helpers/store.ts';
import type { Automation, DrumState, EffectsLoopState, Scene } from '../src/types.ts';

const loop: EffectsLoopState = {
  enabled: true, returns: { synth: .8, drums: .7 }, drive: { enabled: true, amount: .2, tone: .6 },
  phaser: { enabled: true, rate: .5, depth: .4, feedback: .2, mix: .2 },
  delay: { enabled: true, time: .2, feedback: .3, mix: .3 }, reverb: { enabled: true, decay: 2, mix: .4 },
  chorus: { enabled: true, rate: .6, depth: .5, mix: .5 }, eq: { enabled: true, low: 1, mid: 2, high: 3 },
  aux: [{ kind: 'echo', level: .25, main: .3, shape: .4 }, { kind: 'hall', level: 0, main: 2, shape: .3 }],
};
const nulls = (length: number) => Array<number | null>(length).fill(null);

test('only the knobs that can be automated are kept, each held to its range and as long as the scene', () => {
  const kept = sanitizeFxAutomation({
    'delay.mix': [2, -1, 'x', null, .5, 9, 9, 9],
    'delay.time': [.5, .5, .5, .5],
    'eq.low': [99, -99, 3],
    'reverb.decay': [1, 1, 1, 1],
    bogus: [1],
    'chorus.mix': [null, null, null, null],
  }, 4)!;
  assert.deepEqual(Object.keys(kept).sort(), ['delay.mix', 'eq.low']);
  assert.deepEqual(kept['delay.mix'], [1, 0, null, null]);
  assert.deepEqual(kept['eq.low'], [12, -12, 3, null]);
  for (const bad of [null, undefined, 3, 'x', [1, 2], {}, { 'delay.mix': 'x' }, { 'delay.mix': [] }]) assert.equal(sanitizeFxAutomation(bad, 4), undefined);
  assert.equal(sanitizeFxAutomation(JSON.parse('{"__proto__": {"delay.mix": [1]}}'), 4), undefined);
  assert.deepEqual(Object.keys(FX_PARAMS), FX_AUTOMATABLE);
});

test('a scene made longer takes its automation round again, one made shorter loses its last bars, and a new signature keeps the bars', () => {
  const one = withFxAutomationValues(undefined, 'reverb.mix', [0, 5], [.2, .9], 16)!;
  const two = fitFxAutomation(one, 16, 2)!;
  assert.equal(two['reverb.mix'].length, 32);
  assert.deepEqual([two['reverb.mix'][0], two['reverb.mix'][16], two['reverb.mix'][21]], [.2, .2, .9]);
  assert.deepEqual(fitFxAutomation(two, 16, 1), one);
  assert.deepEqual(fitFxAutomation(one, 16, 1), one, 'the same length is left as it is');
  const third = resizeFxAutomationEachBar(two, 16, 12)!;
  assert.equal(third['reverb.mix'].length, 24);
  assert.deepEqual([third['reverb.mix'][0], third['reverb.mix'][5], third['reverb.mix'][12], third['reverb.mix'][17]], [.2, .9, .2, .9]);
  const longer = resizeFxAutomationEachBar(one, 16, 20)!;
  assert.equal(longer['reverb.mix'].length, 20);
  assert.deepEqual(longer['reverb.mix'].slice(16), [null, null, null, null]);
});

test('values are drawn into steps, rubbed out with null, and the last one takes the whole knob away', () => {
  let automation = withFxAutomationValues(undefined, 'delay.feedback', [1, 2], [.4, 5], 8)!;
  assert.deepEqual(automation['delay.feedback'], [null, .4, .85, null, null, null, null, null]);
  assert.equal(withFxAutomationValues(automation, 'delay.time', [1], [.4], 8), automation, 'a knob that cannot be automated changes nothing');
  assert.deepEqual(withFxAutomationValues(automation, 'delay.feedback', [9, -1, 1.5], [.1, .1, .1], 8), automation, 'a step that is not there changes nothing');
  automation = withFxAutomationValues(automation, 'delay.feedback', [1, 2], [null, null], 8) as Automation;
  assert.equal(automation, undefined);
  const two = withFxAutomationValues(withFxAutomationValues(undefined, 'eq.mid', [0], [3], 4), 'chorus.mix', [1], [.5], 4)!;
  assert.deepEqual(Object.keys(withoutFxAutomation(two, 'eq.mid')!), ['chorus.mix']);
  assert.equal(withoutFxAutomation(withoutFxAutomation(two, 'eq.mid'), 'chorus.mix'), undefined);
});

test('a step sets each automated knob to its value, or to where the project has it, and a knob being recorded plays where it is', () => {
  const automation = { 'delay.mix': [.9, null, .1], 'auxA.level': [null, .6, null] } as Automation;
  assert.deepEqual(fxStepValues(automation, 0, loop), { 'delay.mix': .9, 'auxA.level': .25 });
  assert.deepEqual(fxStepValues(automation, 1, loop), { 'delay.mix': .3, 'auxA.level': .6 });
  assert.deepEqual(fxStepValues(automation, 1, loop, { 'delay.mix': .7, 'reverb.mix': .1, 'delay.time': 1 }), { 'delay.mix': .7, 'auxA.level': .6, 'reverb.mix': .1 });
  assert.equal(fxStepValues(undefined, 0, loop), null);
  assert.equal(fxStepValues({}, 0, loop), null);
  for (const key of FX_AUTOMATABLE) assert.ok(fxOwnValue(loop, key) >= FX_PARAMS[key].min && fxOwnValue(loop, key) <= FX_PARAMS[key].max, key);
  assert.equal(fxOwnValue({ ...loop, chorus: undefined, eq: undefined, aux: undefined }, 'chorus.mix'), .6, 'a knob a project has not set shows the starting value');
});

test('live and export agree: the timeline of a scene cut into bars is what each step sets', () => {
  const signature = '3/4' as const, perBar = barSteps(signature), bars = 2;
  const steps = (count: number) => Array.from({ length: count }, () => ({ active: false, velocity: .7 }));
  const automation = sanitizeFxAutomation({
    'delay.mix': Array.from({ length: perBar * bars }, (_, step) => (step % 3 === 0 ? step / 30 : null)),
    'eq.high': Array.from({ length: perBar * bars }, (_, step) => (step === 14 ? -7 : null)),
  }, perBar * bars);
  const scene = {
    id: 's', name: 'S', signature, lanes: { 1: steps(perBar * bars) }, laneBars: { 1: bars },
    drums: { kick: { steps: Array(perBar * bars).fill(false) } }, fxAutomation: automation,
  } as unknown as Scene;
  const cut = sceneAsBars(scene);
  assert.equal(cut.length, bars);
  const times = barTimes(cut.map(bar => bar.signature), 2);
  const timeline = fxTimeline(cut.map(bar => bar.fxAutomation), cut.map(() => perBar), times, loop);
  assert.equal(timeline.length, perBar * bars);
  timeline.forEach((entry, step) => {
    assert.deepEqual(entry.values, fxStepValues(automation, step, loop), `step ${step}`);
    const bar = Math.floor(step / perBar);
    assert.ok(Math.abs(entry.time - (times[bar].start + (step % perBar) * times[bar].duration / perBar)) < 1e-9);
  });
  assert.deepEqual(Object.keys(timeline[0].values).sort(), ['delay.mix', 'eq.high']);
  assert.deepEqual(fxTimeline([undefined, undefined], [perBar, perBar], times, loop), [], 'nothing automated leaves nothing to schedule');
});

test('turning a knob is split into the part that is recorded and the part that is made as it always was', () => {
  const only = splitFxAutomated({ delay: { ...loop.delay, mix: .8 } }, loop);
  assert.deepEqual(only.moved, { 'delay.mix': .8 });
  assert.equal(only.rest, null, 'nothing is left of it');
  const both = splitFxAutomated({ delay: { ...loop.delay, mix: .8, time: .5 } }, loop);
  assert.deepEqual(both.moved, { 'delay.mix': .8 });
  assert.deepEqual(both.rest, { delay: { ...loop.delay, time: .5 } }, 'the time is changed and the mix stays');
  const returns = splitFxAutomated({ returns: { ...loop.returns, drums: .2 } }, loop);
  assert.deepEqual([returns.moved, returns.rest], [{ 'returns.drums': .2 }, null]);
  const aux = splitFxAutomated({ aux: [{ ...loop.aux![0], level: .9 }, loop.aux![1]] }, loop);
  assert.deepEqual([aux.moved, aux.rest], [{ 'auxA.level': .9 }, null]);
  const eq = splitFxAutomated({ eq: { ...loop.eq!, mid: -4 } }, loop);
  assert.deepEqual([eq.moved, eq.rest], [{ 'eq.mid': -4 }, null]);
  const plain = splitFxAutomated({ enabled: false }, loop);
  assert.deepEqual([plain.moved, plain.rest], [{}, { enabled: false }]);
  const kind = splitFxAutomated({ reverb: { ...loop.reverb, kind: 'hall' } }, loop);
  assert.deepEqual([kind.moved, kind.rest], [{}, { reverb: { ...loop.reverb, kind: 'hall' } }], 'a reverb that is not a knob is not recorded');
});

test('a scene saved without effects automation loads as before, and hostile automation is bounded', () => {
  const service = setup();
  const file = JSON.parse(JSON.stringify(service.exportProject()));
  assert.equal(file.project.scenes.some((scene: any) => 'fxAutomation' in scene), false, 'a project that never automated them stores nothing');
  ok(service.setFxAutomation('reverb.mix', [3], [.8]));
  const withAutomation = JSON.parse(JSON.stringify(service.exportProject()));
  assert.deepEqual(withAutomation.project.scenes[0].fxAutomation['reverb.mix'].slice(2, 5), [null, .8, null]);
  const older = JSON.parse(JSON.stringify(withAutomation));
  delete older.project.scenes[0].fxAutomation;
  return service.importProject(older).then(async result => {
    assert.equal(result.ok, true, 'a file from before there was effects automation opens, and is not reported damaged');
    assert.equal('fxAutomation' in service.snapshot().scenes[0], false);
    const hostile = JSON.parse(JSON.stringify(withAutomation));
    hostile.project.scenes[0].fxAutomation = { 'delay.mix': [99, 'x', -3, ...Array(40).fill(1)], 'delay.time': [1], 'eq.low': 'loud' };
    assert.equal((await service.importProject(hostile)).ok, true);
    const kept = service.snapshot().scenes[0].fxAutomation;
    assert.deepEqual(Object.keys(kept), ['delay.mix']);
    assert.equal(kept['delay.mix'].length, 16);
    assert.deepEqual(kept['delay.mix'].slice(0, 3), [1, null, 0]);
  });
});

test('sanitizeScenes holds a scene\'s automation to its length in bars', () => {
  const state = defaults().drumState;
  const scenes = sanitizeScenes([{
    id: 'a', name: 'A', lanes: { 1: Array.from({ length: 32 }, () => ({ active: false, velocity: .7 })) }, laneBars: { 1: 2 }, drums: state,
    fxAutomation: { 'delay.mix': Array(100).fill(.5) },
  }], state)!;
  assert.equal(scenes[0].fxAutomation!['delay.mix'].length, 32, 'two bars of sixteen');
});

test('copying and resizing: the scene a new one is made from hands it its automation, and the signature changes it with the bars', () => {
  const service = setup();
  ok(service.setFxAutomation('delay.mix', [2], [.7]));
  ok(service.setDrumBars(2));
  ok(service.setFxAutomation('delay.mix', [20], [.5]));
  assert.equal(service.snapshot().scenes[0].fxAutomation['delay.mix'].length, 32);
  ok(service.setDrumBars(1));
  assert.equal(service.snapshot().scenes[0].fxAutomation['delay.mix'].length, 16, 'the second bar goes with the drums\' second bar');
  assert.equal(service.snapshot().scenes[0].fxAutomation['delay.mix'][2], .7);
  ok(service.setSceneSignature('3/4'));
  assert.equal(service.snapshot().scenes[0].fxAutomation['delay.mix'].length, 12);
  ok(service.setSceneSignature('5/4'));
  const stretched = service.snapshot().scenes[0].fxAutomation['delay.mix'];
  assert.equal(stretched.length, 20);
  assert.equal(stretched[2], .7);
  const copy = ok(service.createScene({ sceneId: crypto.randomUUID() }));
  assert.deepEqual(copy.scenes[1].fxAutomation, copy.scenes[0].fxAutomation, 'a copy of the scene has it');
  const second = (service: LocalProjectService) => service.snapshot().scenes.find((scene: any) => scene.id === service.snapshot().currentSceneId);
  ok(service.setFxAutomation('delay.mix', [2], [null]));
  assert.equal('fxAutomation' in second(service), false);
  assert.ok(service.snapshot().scenes.some((scene: any) => scene.fxAutomation), 'the scene it was copied from keeps its own');
});

// A fake live context that remembers what each parameter was moved to.
class LiveParam { value = 1; defaultValue = 1; calls: Array<[number, number]> = []; setTargetAtTime(value: number, at: number) { this.value = value; this.calls.push([value, at]); } }
class LiveNode {
  to: LiveNode[] = [];
  gain = new LiveParam(); frequency = new LiveParam(); Q = new LiveParam(); delayTime = new LiveParam();
  threshold = { value: 0 }; knee = { value: 0 }; ratio = { value: 0 }; attack = { value: 0 }; release = { value: 0 };
  curve?: Float32Array; oversample?: string; type?: string; buffer?: unknown; channelCount?: number; channelCountMode?: string;
  connect(node: LiveNode) { this.to.push(node); return node; }
  disconnect() { this.to = []; }
  start() {}
  stop() {}
}
const liveContext = () => {
  const make = () => new LiveNode();
  return {
    sampleRate: 1000, currentTime: 0, state: 'running', destination: make(), close: async () => {},
    createGain: make, createDynamicsCompressor: make, createWaveShaper: make, createDelay: make, createConvolver: make,
    createBiquadFilter: make, createOscillator: make, createChannelMerger: make,
    createBuffer: (channels: number, length: number) => { const data = Array.from({ length: channels }, () => new Float32Array(length)); return { getChannelData: (channel: number) => data[channel] }; },
  } as unknown as AudioContext;
};

test('live, a step\'s values glide the effects there on both buses, a knob the next step leaves goes back, and Stop puts the project\'s settings back', async () => {
  const engine = new AudioEngine(liveContext);
  try {
    engine.setEffectsLoop(loop);
    engine.createLane('synth');
    engine.createLane('drums');
    const buses = (engine as any).effects as Map<string, any>, room = (engine as any).room, eq = (engine as any).live.eq as LiveNode[];
    const synth = buses.get('synth'), drums = buses.get('drums');
    assert.equal(synth.wet.delay.gain.value, .3);
    engine.automateEffects({ 'delay.mix': .9, 'delay.feedback': .5, 'reverb.mix': .5, 'eq.low': 6, 'returns.synth': .2, 'auxA.level': .75, 'drive.tone': 1, 'phaser.mix': .6, 'chorus.mix': .1 }, 1);
    for (const bus of [synth, drums]) {
      assert.equal(bus.wet.delay.gain.value, .9);
      assert.equal(bus.feedback.gain.value, .5);
      assert.equal(bus.wet.auxA.gain.value, .75);
      assert.equal(bus.tone.frequency.value, 400 * 40);
      assert.equal(bus.wet.phaser.gain.value, .3);
      assert.equal(bus.wet.chorus.gain.value, .1);
    }
    assert.equal(room.wet.gain.value, .5 * reverbLevel(2));
    assert.equal(eq[0].gain.value, 6);
    assert.equal(synth.output.gain.value, .2);
    assert.equal(synth.reverbReturn.gain.value, .2);
    assert.equal(drums.output.gain.value, .7, 'the drums\' return was not the one automated');
    assert.equal(synth.wet.delay.gain.calls.at(-1)[1], 1, 'it is moved at the step\'s time');
    // The next step leaves a knob out: it goes back where the project has it, and the other stays held.
    engine.automateEffects({ 'delay.mix': .1 }, 2);
    assert.equal(synth.wet.delay.gain.value, .1);
    assert.equal(synth.feedback.gain.value, .3);
    assert.equal(room.wet.gain.value, .4 * reverbLevel(2));
    assert.equal(eq[0].gain.value, 1);
    assert.equal(synth.output.gain.value, .8);
    // A knob turned meanwhile does not undo what a step is holding.
    engine.setEffectsLoop({ ...loop, delay: { ...loop.delay, time: .3 } });
    assert.equal(synth.wet.delay.gain.value, .1);
    engine.endEffectsAutomation();
    assert.equal(synth.wet.delay.gain.value, .3, 'Stop puts the project\'s setting back');
    // A level automated to nothing glides to near silence, as every level does live.
    engine.automateEffects({ 'delay.mix': 0 }, 3);
    assert.equal(synth.wet.delay.gain.value, NEAR_SILENT);
    engine.endEffectsAutomation();
    // An effect that is switched off stays off whatever a step says.
    engine.setEffectsLoop({ ...loop, delay: { ...loop.delay, enabled: false } });
    engine.automateEffects({ 'delay.mix': .9 }, 4);
    assert.equal(synth.wet.delay.gain.value, NEAR_SILENT);
    assert.equal(fxGraphValue('eq.low', 50, loop), 12);
  } finally { await engine.dispose(); }
});

test('a bus made after a step has begun is given what the step holds', async () => {
  const engine = new AudioEngine(liveContext);
  try {
    engine.setEffectsLoop(loop);
    engine.getContext();
    engine.automateEffects({ 'delay.mix': .9 }, 1);
    engine.createLane('synth');
    const synth = ((engine as any).effects as Map<string, any>).get('synth');
    assert.equal(synth.wet.delay.gain.value, .9, 'the first sound of a project that has not played yet');
  } finally { await engine.dispose(); }
});

// Enough of an offline context to see what an export connects to what, and what moves.
class Param { value = 0; defaultValue = 1; calls: Array<[number, number]> = []; setTargetAtTime(value: number, at: number) { this.calls.push([value, at]); } setValueAtTime() {} linearRampToValueAtTime() {} }
class Node {
  to: Node[] = [];
  gain = new Param(); frequency = new Param(); Q = new Param(); delayTime = new Param();
  threshold = new Param(); knee = new Param(); ratio = new Param(); attack = new Param(); release = new Param();
  curve?: Float32Array; oversample?: string; type?: string; channelCount?: number; channelCountMode?: string; buffer?: unknown;
  constructor(readonly kind: string) {}
  connect(node: Node) { this.to.push(node); return node; }
  start() {}
}
class Offline {
  static last: Offline;
  nodes: Node[] = [];
  destination = new Node('destination');
  constructor(readonly channels: number, readonly length: number, readonly sampleRate: number) { Offline.last = this; }
  private node(kind: string) { const node = new Node(kind); this.nodes.push(node); return node; }
  createGain = () => { const node = this.node('gain'); node.gain.value = 1; return node; };
  createDynamicsCompressor = () => this.node('limiter');
  createWaveShaper = () => this.node('shaper');
  createDelay = () => this.node('delay');
  createConvolver = () => this.node('convolver');
  createBiquadFilter = () => this.node('filter');
  createOscillator = () => this.node('oscillator');
  createChannelMerger = () => this.node('merger');
  createBufferSource = () => this.node('source');
  createBuffer(channels: number, length: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { length, getChannelData: (channel: number) => data[channel] };
  }
  startRendering = async () => this.createBuffer(2, this.length);
}

test('an export of a project with no effects automation is the graph it always was, and with some the same graph moves the knobs', async () => {
  const original = globalThis.OfflineAudioContext;
  globalThis.OfflineAudioContext = Offline as unknown as typeof OfflineAudioContext;
  try {
    const plain: EffectsLoopState = {
      enabled: true, returns: { synth: .8, drums: .7 }, drive: { enabled: false, amount: .2, tone: .6 },
      phaser: { enabled: false, rate: .5, depth: .4, feedback: .2, mix: .2 },
      delay: { enabled: true, time: .2, feedback: .3, mix: .3 }, reverb: { enabled: true, decay: 2, mix: .3 },
    };
    const drums = Object.fromEntries(DRUM_INSTRUMENTS.map((instrument: DrumInstrument) => [instrument, {
      steps: Array.from({ length: 16 }, (_, step) => instrument === 'kick' ? step % 4 === 0 : instrument === 'snare' && step % 8 === 4),
      muted: false, solo: false, settings: { volume: .8, tone: .5, extra: .5, tune: 0, humanize: 0, pan: 0 },
    }])) as DrumState;
    const arrangement = (extra: Partial<ExportArrangement> = {}): ExportArrangement => ({
      tempo: 120, synths: [], drumState: drums, drumKitId: 'clean-analog', drumMasterVolume: 1, drumSwing: 0,
      drumFx: { sends: { reverb: .3, delay: .2, drive: 0, phaser: 0 }, returnLevel: 1 }, effectsLoop: plain, ...extra,
    });
    const render = async (extra?: Partial<ExportArrangement>) => {
      await renderArrangement(arrangement(extra));
      const ctx = Offline.last;
      const moved = ctx.nodes.flatMap(node => [node.gain, node.frequency, node.delayTime]).filter(param => param.calls.length > 0);
      return { ctx, moved, shape: ctx.nodes.map(node => `${node.kind}>${node.to.map(next => next.kind).join(',')}`) };
    };
    const before = await render();
    assert.deepEqual(before.shape, [
      'gain>limiter', 'limiter>shaper', 'shaper>destination', 'source>gain', 'gain>gain,gain,gain', 'gain>gain',
      'delay>gain,gain', 'gain>delay', 'gain>gain', 'gain>delay', 'convolver>gain', 'gain>gain', 'gain>convolver',
    ], 'the graph as it was before effects automation, node for node');
    assert.equal(before.moved.length, 0, 'and nothing in it is moved');
    const bars = (fxAutomation?: Automation) => ({ bars: [{ id: 'a', name: 'A', lanes: {}, drums: { kick: { steps: drums.kick.steps } }, ...(fxAutomation ? { fxAutomation } : {}) } as unknown as Scene] });
    assert.deepEqual((await render(bars())).shape, before.shape, 'a scene that says no automation is the same graph');
    assert.equal((await render(bars())).moved.length, 0);
    assert.equal((await render({ fxAutomation: undefined })).moved.length, 0);

    // With the delay's mix and the reverb's automated, the same graph is built and those two levels move.
    const automation = sanitizeFxAutomation({ 'delay.mix': [.9, ...nulls(7), 0, ...nulls(7)], 'reverb.mix': [null, .7, ...nulls(14)] }, 16)!;
    const moving = await render({ fxAutomation: automation });
    assert.deepEqual(moving.shape, before.shape, 'no node is added or taken away');
    const sixteen = moving.moved.filter(param => param.calls.length === 16);
    assert.equal(sixteen.length, 2, 'the delay\'s level and the reverb\'s each move on every step');
    const delay = sixteen.find(param => param.calls[0][0] === .9)!;
    assert.deepEqual(delay.calls.map(call => call[0]), [.9, ...Array(7).fill(.3), NEAR_SILENT, ...Array(7).fill(.3)]);
    assert.ok(delay.calls.every((call, step) => step === 0 || Math.abs(call[1] - delay.calls[step - 1][1] - .125) < 1e-9), 'a sixteenth of a bar of 2 seconds apart');
    const reverb = sixteen.find(param => param !== delay)!;
    assert.deepEqual(reverb.calls.map(call => call[0]).slice(0, 3), [.3 * reverbLevel(2), .7 * reverbLevel(2), .3 * reverbLevel(2)]);

    // The same sweep in a scene cut from a song gives the same.
    const song = await render(bars(automation));
    assert.deepEqual(song.moved.filter(param => param.calls.length === 16).map(param => param.calls.map(call => call[0])), sixteen.map(param => param.calls.map(call => call[0])));
    // A bus nothing was heard on at rest is built when its level is automated up.
    const aux = await render({ fxAutomation: sanitizeFxAutomation({ 'auxA.level': [1, ...nulls(15)] }, 16)!, drumFx: { sends: { reverb: .3, delay: .2, drive: 0, phaser: 0, auxA: .5 }, returnLevel: 1 }, effectsLoop: { ...plain, aux: [{ kind: 'echo', level: 0, main: .3, shape: .4 }, { kind: 'hall', level: 0, main: 2, shape: .3 }] } });
    const quiet = await render({ drumFx: { sends: { reverb: .3, delay: .2, drive: 0, phaser: 0, auxA: .5 }, returnLevel: 1 }, effectsLoop: { ...plain, aux: [{ kind: 'echo', level: 0, main: .3, shape: .4 }, { kind: 'hall', level: 0, main: 2, shape: .3 }] } });
    assert.ok(aux.ctx.nodes.length > quiet.ctx.nodes.length, 'an aux bus that is automated up from nothing is built');
    assert.equal(barSteps(undefined), 16);
  } finally { globalThis.OfflineAudioContext = original; }
});
