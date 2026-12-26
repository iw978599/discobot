// Live sessions, stage 2: browsers editing one project through the room's real rules. Each browser
// is a real project store with a session; the room is server/src/live.ts. Messages and timers are
// delivered by hand, so a test chooses which edits cross on their way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LocalProjectService } from '../src/services/localService.ts';
import type { RandomChoice } from '../src/services/randomize.ts';
import { readJam, readKey, BATCH_MS, CLOCK_PINGS, JOIN_WAIT_MS, LISTEN_WAIT_MS, createLiveSession, editKeys, overlap, liveSessionMessage, liveUnavailableReason, type HeardJam, type LiveAnchor, type LivePlay, type LiveStatus } from '../src/services/liveSession.ts';
import { formerSelf, freeColour, joined, left, received, type Peer } from '../../server/src/live.ts';
import { comparable, defaults, ok, setup, storage } from './helpers/store.ts';

test('live setup distinguishes a build without accounts and a browser without WebSocket support', () => {
  assert.match(liveUnavailableReason(false, true), /accounts are not enabled/);
  assert.match(liveUnavailableReason(false, false), /accounts are not enabled/);
  assert.match(liveUnavailableReason(true, false), /WebSocket connections are not supported/);
  assert.equal(liveUnavailableReason(true, true), '');
});

test('live feedback distinguishes connecting, joining, waiting, participants and unavailability', () => {
  const status: LiveStatus = { state: 'connecting', me: null, others: [], playing: null, locks: {} };
  assert.match(liveSessionMessage(status), /Connecting/);
  assert.match(liveSessionMessage({ ...status, state: 'joining' }), /receiving its project/);
  assert.match(liveSessionMessage({ ...status, state: 'live' }), /Waiting for collaborators/);
  assert.equal(liveSessionMessage({ ...status, state: 'live', others: [{ id: 'peer', user: 'collaborator', colour: 1, since: 1 }] }), 'In this live session with');
  assert.match(liveSessionMessage({ ...status, state: 'closed' }), /unavailable or disconnected/);
  assert.match(liveSessionMessage({ ...status, state: 'closed' }), /may not support live sessions/);
});

function room() {
  const peers: Peer[] = [];
  const browsers: Browser[] = [];
  let now = 0, since = 0;
  const timers: Array<{ at: number; run: () => void; done: boolean }> = [];

  // A browser with a project of its own (the first one made shares the helper's storage).
  // `skew` is how far this browser's computer clock is ahead of the room's. `was` is the member this
  // browser was before its connection was lost, as it tells the room on coming back.
  function browser(user: string, store?: LocalProjectService, skew = 0, was?: string) {
    if (!store) {
      storage.clear();
      store = new LocalProjectService();
      store.initialize(defaults());
    }
    const inbox: string[] = [];
    const sent: any[] = [];
    const saving: boolean[] = [];
    let events!: { received(text: string): void; closed(): void };
    // The studio's transport, pretended: what it was told to start, how often to stop, and where it is.
    const music = { started: [] as LivePlay[], stops: 0, now: null as LiveAnchor | null };
    // What the others played, as this browser heard it.
    const heard: HeardJam[] = [];
    const refused: string[] = [];
    // The key and scale in use here, and who changed it.
    const key = { now: { key: 'C', scale: 'minor-pentatonic' } as RandomChoice, from: [] as Array<string | null> };
    const id = peers.some(entry => entry.id === user) ? `${user}${since + 1}` : user;
    const peer: Peer = { id, user, colour: freeColour(peers), since: ++since, send: text => inbox.push(text) };
    const session = createLiveSession({
      store,
      connect: handlers => {
        events = handlers;
        return {
          send: text => { sent.push(JSON.parse(text)); received(peers, peer, text); },
          close: () => { const at = peers.indexOf(peer); if (at >= 0) { peers.splice(at, 1); left(peers, peer); } },
        };
      },
      later: (run, ms) => { const timer = { at: now + ms, run, done: false }; timers.push(timer); return () => { timer.done = true; }; },
      saving: on => saving.push(on),
      wall: () => now + skew,
      jam: played => heard.push(played),
      key: { get: () => key.now, take: (choice, by) => { key.now = choice; key.from.push(by); } },
      refused: message => refused.push(message),
      transport: {
        start: play => { music.started.push(play); music.now = { wall: play.wall, tick: play.tick, mode: play.mode, entry: play.entry, countIn: play.countIn }; },
        stop: () => { music.stops++; music.now = null; },
        now: () => music.now,
      },
    });
    const old = formerSelf(peers, user, was);
    if (old) { peers.splice(peers.findIndex(entry => entry.id === old.id), 1); left(peers, old); }
    peers.push(peer);
    joined(peers, peer);
    // The connection is lost on this browser's side, and the room does not hear of it.
    const drop = () => events.closed();
    const made = { user, store, session, inbox, sent, saving, music, heard, key, refused, drop, receive: (text: string) => events.received(text) };
    browsers.push(made);
    return made;
  }

  // Delivers everything waiting, and what that sends, until the room is quiet.
  async function deliver() {
    for (let round = 0; round < 50; round++) {
      let any = false;
      for (const entry of browsers) {
        while (entry.inbox.length) { any = true; entry.receive(entry.inbox.shift()!); }
        await entry.session.settled();
      }
      if (!any) return;
    }
    throw new Error('the room never went quiet');
  }

  // Moves the clock on, running the timers that come due, in order.
  function tick(ms = BATCH_MS) {
    now += ms;
    for (const timer of timers.filter(entry => !entry.done && entry.at <= now).sort((a, b) => a.at - b.at)) {
      timer.done = true;
      timer.run();
    }
  }

  // Lets the clocks be measured: each browser's round trips through the room, which take no time here.
  async function clocks() {
    for (let round = 0; round <= CLOCK_PINGS; round++) { tick(300); await deliver(); }
  }

  return { browser, deliver, tick, clocks, wallOf: (skew: number) => now + skew };
}
type Browser = ReturnType<ReturnType<typeof room>['browser']>;

// What two browsers must agree on: the project as the store would keep it (a project that has come
// through the checks has every setting filled in), but not which scene each has open.
function shape(store: LocalProjectService) {
  const project = store.normalized((store.exportProject() as any).project) as any;
  return comparable({
    tempo: project.tempo, scenes: project.scenes, song: project.song, effectsLoop: project.effectsLoop, drumFx: project.drumFx,
    synths: project.synths.map(({ synthId, synthParams, synthModelId, synthModelParams, name, preset, swing }: any) => ({ synthId, synthParams, synthModelId, synthModelParams, name, preset, swing })),
    drums: Object.fromEntries(Object.entries(project.drumState).map(([drum, lane]: [string, any]) => [drum, { settings: lane.settings, sampleId: lane.sampleId }])),
    guests: project.guests,
  });
}
const kick = (store: LocalProjectService) => (store.snapshot() as any).drumState.kick.steps.map((step: any) => step === true || step?.active === true);

// Ben's computer clock is five seconds ahead of Ann's.
const BEN_AHEAD = 5_000;
async function twoInSession() {
  const live = room();
  const ann = live.browser('ann', setup());
  await live.deliver();
  const ben = live.browser('ben', undefined, BEN_AHEAD);
  await live.deliver();
  await live.clocks();
  return { live, ann, ben };
}
// Pressing Play in a browser: its transport starts, and the session is told.
function press(browser: { music: { now: LiveAnchor | null }; session: { sendPlay(anchor: LiveAnchor): void } }, anchor: LiveAnchor) {
  browser.music.now = anchor;
  browser.session.sendPlay(anchor);
}

test('the parts of the project an edit changes overlap where one contains the other', () => {
  const cell = editKeys({ type: 'drum.step', instrument: 'kick', step: 3, active: true }, 's1');
  const grid = editKeys({ type: 'drum.state', state: {} }, 's1');
  const otherScene = editKeys({ type: 'drum.step', instrument: 'kick', step: 3, active: true }, 's2');
  const settings = editKeys({ type: 'drum.settings', instrument: 'kick', settings: { volume: .4 } }, 's1');
  assert.ok(overlap(cell, grid), 'a whole drum state and one of its cells');
  assert.ok(!overlap(cell, otherScene), 'the same cell in another scene');
  assert.ok(overlap(settings, grid), 'a whole drum state holds every drum\'s settings');
  const cutoff = editKeys({ type: 'synth.params', synthId: 1, patch: { filter: { cutoff: 900 } } as any }, 's1');
  const resonance = editKeys({ type: 'synth.params', synthId: 1, patch: { filter: { resonance: .5 } } as any }, 's1');
  const model = editKeys({ type: 'synth.model', synthId: 1, modelId: 'minimoog' as any }, 's1');
  assert.ok(!overlap(cutoff, resonance), 'two knobs of one lane');
  assert.ok(overlap(cutoff, model), 'a model sets the whole sound');
  assert.ok(overlap(editKeys({ type: 'scene.replace' }, 's1'), cutoff), 'the whole project overlaps everything');
  assert.deepEqual(editKeys({ type: 'scene.select', sceneId: 's2' }, 's1'), []);
});

test('someone joining takes the project of the person already there, who alone saves it', async () => {
  const { ann, ben } = await twoInSession();
  assert.equal(ann.session.status().state, 'live');
  assert.equal(ben.session.status().state, 'live');
  assert.deepEqual(shape(ben.store), shape(ann.store));
  assert.deepEqual(ann.saving, [true]);
  assert.deepEqual(ben.saving, [false]);
  assert.deepEqual(ben.session.status().others.map(member => member.user), ['ann']);
});

test('an edit reaches the other person, outside their undo, and opening a scene is not sent', async () => {
  const { live, ann, ben } = await twoInSession();
  ok(ann.store.setTempo(141));
  ok(ann.store.setDrumStep('kick', 2, true));
  live.tick();
  await live.deliver();
  assert.equal(ben.store.getTempo().tempo, 141);
  assert.equal(kick(ben.store)[2], true);
  assert.equal(ben.store.undoSteps().undo, 0, 'another person\'s edit is theirs to undo');
  assert.ok(ann.store.undoSteps().undo > 0);

  const first = ann.store.openSceneId();
  const second = ok(ann.store.createScene({ empty: true })).currentSceneId;
  live.tick();
  await live.deliver();
  assert.equal(ben.store.openSceneId(), first, 'a scene made by someone else is made here, and not opened');
  assert.ok(ben.store.hasScene(second));
  ann.sent.length = 0;
  ok(ann.store.selectScene(first));
  live.tick();
  await live.deliver();
  assert.deepEqual(ann.sent, []);
});

test('a knob turned through many values is one message', async () => {
  const { live, ann, ben } = await twoInSession();
  ann.sent.length = 0;
  for (let tempo = 100; tempo < 130; tempo++) ok(ann.store.setTempo(tempo));
  live.tick();
  await live.deliver();
  assert.equal(ann.sent.length, 1);
  assert.equal(ann.sent[0].edits.length, 1);
  assert.equal(ben.store.getTempo().tempo, 129);
});

test('two edits to one part that cross on their way end the same in both browsers, the later one on top', async () => {
  const { live, ann, ben } = await twoInSession();
  // Ann writes the whole drum grid with step 5 on; at the same moment Ben turns step 5 off and 9 on.
  // Ann's reaches the room first, so Ben's cells land on top of her grid everywhere.
  const state = structuredClone((ann.store.snapshot() as any).drumState);
  state.kick.steps = state.kick.steps.map((_: unknown, at: number) => at === 5);
  ok(ann.store.setDrumState(state));
  ok(ben.store.setDrumStep('kick', 5, false));
  ok(ben.store.setDrumStep('kick', 9, true));
  live.tick();
  await live.deliver();
  assert.equal(kick(ann.store)[5], false);
  assert.equal(kick(ann.store)[9], true);
  assert.deepEqual(kick(ann.store), kick(ben.store));
  assert.deepEqual(shape(ann.store), shape(ben.store));
});

test('the room\'s order decides between crossing edits, whoever made them', async () => {
  const { live, ann, ben } = await twoInSession();
  const state = structuredClone((ann.store.snapshot() as any).drumState);
  state.kick.steps = state.kick.steps.map((_: unknown, at: number) => at === 5);
  // Ben's goes first: Ann's whole grid is ordered after it and wins everywhere.
  ok(ben.store.setDrumStep('kick', 9, true));
  live.tick();
  ok(ann.store.setDrumState(state));
  live.tick();
  await live.deliver();
  assert.equal(kick(ben.store)[9], false);
  assert.equal(kick(ann.store)[5], true);
  assert.deepEqual(kick(ann.store), kick(ben.store));
});

test('an edit made in another scene lands in that scene, and each person stays where they are', async () => {
  const { live, ann, ben } = await twoInSession();
  const first = ann.store.openSceneId();
  const second = ok(ann.store.createScene({ empty: true })).currentSceneId;
  live.tick();
  await live.deliver();
  ok(ann.store.setDrumStep('kick', 3, true));
  ok(ben.store.setDrumStep('kick', 1, true));
  live.tick();
  await live.deliver();
  assert.equal(ann.store.openSceneId(), second);
  assert.equal(ben.store.openSceneId(), first);
  assert.equal(kick(ann.store)[1], false);
  assert.equal(kick(ann.store)[3], true);
  assert.equal(kick(ben.store)[1], true);
  assert.equal(kick(ben.store)[3], false);
  assert.deepEqual(shape(ann.store), shape(ben.store));
});

// docs/SCENE_SOUNDS_PLAN.md: a lane's sound in a scene with its own is that scene's.
test('a sound edited in a scene with a sound of its own changes it there alone, for both people', async () => {
  const { live, ann, ben } = await twoInSession();
  const first = ann.store.openSceneId();
  const second = ok(ann.store.createScene()).currentSceneId;
  ok(ann.store.setSceneSound(1, true));
  live.tick();
  await live.deliver();
  ok(ann.store.setSynthParams(1, { oscillator: { type: 'square' } } as never));
  live.tick();
  await live.deliver();
  assert.equal(ben.store.openSceneId(), first, 'Ben is still in the first scene');
  const wave = (store: typeof ann.store) => store.snapshot().synths[0].synthParams.oscillator.type;
  assert.notEqual(wave(ben.store), 'square', 'which plays the shared sound');
  ok(ben.store.selectScene(second));
  assert.equal(wave(ben.store), 'square', 'and the second scene has Ann\'s');
  assert.deepEqual(shape(ann.store), shape(ben.store));
});

test('undo sends the whole project, and everyone takes it', async () => {
  const { live, ann, ben } = await twoInSession();
  const before = ann.store.getTempo().tempo;
  ok(ann.store.setTempo(150));
  live.tick();
  await live.deliver();
  assert.equal(ben.store.getTempo().tempo, 150);
  assert.ok(ann.store.undo());
  await live.deliver();
  assert.equal(ben.store.getTempo().tempo, before);
  assert.equal(ann.sent.at(-1).t, 'replace');
  assert.deepEqual(shape(ann.store), shape(ben.store));
});

test('Reset All, which makes a scene inside the store, sends the whole project', async () => {
  const { live, ann, ben } = await twoInSession();
  ok(ann.store.setDrumStep('kick', 4, true));
  ok(ann.store.createScene({ empty: true }));
  live.tick();
  await live.deliver();
  ok(ann.store.replaceScenes());
  live.tick();
  await live.deliver();
  assert.equal(ann.sent.at(-1).t, 'replace');
  assert.deepEqual(shape(ann.store), shape(ben.store));
  assert.equal(ann.store.openSceneId(), ben.store.openSceneId());
});

test('edits made while the project is on its way are kept, on top of it', async () => {
  const live = room();
  const ann = live.browser('ann', setup());
  await live.deliver();
  // Ben has an older copy of the same project, as anyone it is shared with does.
  ok(ann.store.setDrumStep('kick', 0, true));
  ann.store.flush();
  const older = new LocalProjectService();
  older.initialize(defaults());
  assert.equal(older.openProjectId(), ann.store.openProjectId());
  ok(ann.store.setTempo(133));
  live.tick();
  await live.deliver();
  const ben = live.browser('ben', older);
  // Ben's welcome arrives, and his edit is made before Ann's project does.
  ben.receive(ben.inbox.shift()!);
  await ben.session.settled();
  assert.equal(ben.session.status().state, 'joining');
  ok(ben.store.setDrumStep('kick', 7, true));
  live.tick();
  await live.deliver();
  live.tick();
  await live.deliver();
  assert.equal(ben.store.getTempo().tempo, 133);
  assert.equal(kick(ben.store)[7], true);
  assert.equal(kick(ann.store)[7], true);
  assert.deepEqual(shape(ann.store), shape(ben.store));
});

test('someone joining whose project never comes goes on with their own copy', async () => {
  const live = room();
  live.browser('ann', setup());
  await live.deliver();
  const ben = live.browser('ben');
  ben.receive(ben.inbox.shift()!);
  await ben.session.settled();
  ben.inbox.length = 0;
  live.tick(JOIN_WAIT_MS);
  await ben.session.settled();
  assert.equal(ben.session.status().state, 'live');
});

test('a third person joining is sent the project once, by the person longest in the session', async () => {
  const { live, ann, ben } = await twoInSession();
  ok(ben.store.setTempo(118));
  live.tick();
  await live.deliver();
  ann.sent.length = 0;
  ben.sent.length = 0;
  const cy = live.browser('cy');
  await live.deliver();
  assert.equal(ann.sent.filter(message => message.t === 'state').length, 1);
  assert.equal(ben.sent.filter(message => message.t === 'state').length, 0);
  assert.equal(cy.store.getTempo().tempo, 118);
  assert.deepEqual(cy.saving, [false]);
});

test('when the person saving leaves, the next longest in the session saves', async () => {
  const { live, ann, ben } = await twoInSession();
  ann.session.close();
  assert.equal(ann.session.status().state, 'closed');
  ben.receive(ben.inbox.shift()!);
  await ben.session.settled();
  assert.deepEqual(ben.saving, [false, true]);
  // Nothing more is sent from a session that has ended.
  ann.sent.length = 0;
  ok(ann.store.setTempo(90));
  live.tick();
  assert.deepEqual(ann.sent, []);
});

test('someone whose connection was lost comes back into the session in progress, with its project', async () => {
  const { live, ann, ben } = await twoInSession();
  const annWas = ann.session.status().me!.id;
  ann.drop();
  assert.equal(ann.session.status().state, 'closed');
  ok(ben.store.setTempo(131));
  live.tick();
  await live.deliver();
  const back = live.browser('ann', ann.store, 0, annWas);
  await live.deliver();
  assert.equal(back.session.status().state, 'live');
  assert.equal(back.store.getTempo().tempo, 131);
  assert.deepEqual(shape(back.store), shape(ben.store));
  // Nobody sees the lost connection as a second person, and the one who stayed now saves.
  assert.deepEqual(ben.session.status().others.map(member => member.user), ['ann']);
  assert.deepEqual(back.session.status().others.map(member => member.user), ['ben']);
  assert.deepEqual(ben.saving, [false, true]);
  assert.deepEqual(back.saving, [false]);
});

const anchor = (wall: number, tick = 0): LiveAnchor => ({ wall, tick, mode: 'song', entry: 1, countIn: 32 });

test('music started in one browser starts in the other at the same moment, on its own clock', async () => {
  const { live, ann, ben } = await twoInSession();
  press(ann, anchor(10_000));
  await live.deliver();
  assert.deepEqual(ben.music.started, [{ ...anchor(10_000 + BEN_AHEAD), by: 'ann' }]);
  assert.equal(ben.session.status().playing?.by, 'ann');
  ann.music.now = null;
  ann.session.sendStop();
  await live.deliver();
  assert.equal(ben.music.stops, 1);
  assert.equal(ben.session.status().playing, null);
});

test('pressing Play while someone else plays listens along from where their music is', async () => {
  const { live, ann, ben } = await twoInSession();
  press(ann, anchor(10_000));
  await live.deliver();
  // Ben's browser could not start (its audio was off), and his Play asks where the music is now.
  ben.music.started.length = 0;
  ann.music.now = anchor(30_000, 640);
  assert.equal(ben.session.listen(), true);
  await live.deliver();
  assert.deepEqual(ben.music.started, [{ ...anchor(30_000 + BEN_AHEAD, 640), by: 'ann' }]);
  // Another answer coming late is not a reason to start again.
  ann.music.now = anchor(31_000, 700);
  ann.receive(JSON.stringify({ t: 'transport', kind: 'where', from: 'ben' }));
  await live.deliver();
  assert.equal(ben.music.started.length, 1);
});

test('with nobody to say where the music is, listening along starts from what was last heard', async () => {
  const { live, ann, ben } = await twoInSession();
  press(ann, anchor(10_000));
  await live.deliver();
  ben.music.started.length = 0;
  ann.music.now = null;
  assert.equal(ben.session.listen(), true);
  await live.deliver();
  assert.deepEqual(ben.music.started, []);
  live.tick(LISTEN_WAIT_MS);
  assert.deepEqual(ben.music.started, [{ ...anchor(10_000 + BEN_AHEAD), by: 'ann' }]);
});

test('two people pressing Play at once both end up with the earlier start', async () => {
  const { live, ann, ben } = await twoInSession();
  press(ann, anchor(10_000));
  press(ben, anchor(10_200 + BEN_AHEAD));
  await live.deliver();
  assert.deepEqual(ann.music.started, [], 'Ann started first and keeps her start');
  assert.deepEqual(ben.music.started, [{ ...anchor(10_000 + BEN_AHEAD), by: 'ann' }]);
});

test('someone joining while the music plays is told where it is, against their own clock', async () => {
  const live = room();
  const ann = live.browser('ann', setup());
  await live.deliver();
  ann.music.now = anchor(50_000, 1_000);
  const ben = live.browser('ben', undefined, BEN_AHEAD);
  await live.deliver();
  // The play waits for Ben's clock to be measured against Ann's.
  assert.deepEqual(ben.music.started, []);
  await live.clocks();
  assert.deepEqual(ben.music.started, [{ ...anchor(50_000 + BEN_AHEAD, 1_000), by: 'ann' }]);
});

test('each person says where on the rack they are, once for each change, and again to someone joining', async () => {
  const { live, ann, ben } = await twoInSession();
  const places = () => ann.sent.filter(message => message.t === 'presence').length;
  ann.session.place('drums');
  ann.session.place('drums');
  await live.deliver();
  assert.equal(places(), 1);
  assert.equal(ben.session.status().others[0].at, 'drums');
  const cy = live.browser('cy');
  await live.deliver();
  assert.equal(cy.session.status().others.find(member => member.user === 'ann')?.at, 'drums');
  // Only a unit's name is taken.
  ben.receive(JSON.stringify({ t: 'presence', at: '<b>everywhere</b>', from: 'ann' }));
  await ben.session.settled();
  assert.equal(ben.session.status().others[0].at, 'drums');
});

test('a note played or a drum hit in one browser is heard in the others, with who played it', async () => {
  const { live, ann, ben } = await twoInSession();
  ann.session.sendJam({ kind: 'note', lane: 2, note: 'C#4', velocity: 0.8, on: true });
  ann.session.sendJam({ kind: 'note', lane: 2, note: 'C#4', velocity: 0, on: false });
  ann.session.sendJam({ kind: 'hit', drum: 'snare', velocity: 0.6 });
  await live.deliver();
  assert.deepEqual(ben.heard, [
    { kind: 'note', lane: 2, note: 'C#4', velocity: 0.8, on: true, by: 'ann' },
    { kind: 'note', lane: 2, note: 'C#4', velocity: 0, on: false, by: 'ann' },
    { kind: 'hit', drum: 'snare', velocity: 0.6, by: 'ann' },
  ]);
  assert.deepEqual(ann.heard, [], 'nobody hears their own playing back');
});

test('a note says which sixteenth it landed on, and only a place that could be one is taken', async () => {
  const { live, ann, ben } = await twoInSession();
  ann.session.sendJam({ kind: 'note', lane: 1, note: 'C4', velocity: 1, on: true, tick: 34 });
  await live.deliver();
  assert.equal(ben.heard[0].tick, 34);
  for (const tick of [-2, 1.5, '34', null, Infinity]) assert.deepEqual(readJam({ kind: 'hit', drum: 'kick', velocity: 1, tick }), { kind: 'hit', drum: 'kick', velocity: 1 });
});

const choose = (browser: Browser, key: RandomChoice['key'], scale: RandomChoice['scale']) => { browser.key.now = { key, scale }; browser.session.sendKey(browser.key.now); };

test('the key is everyone\'s: anyone changes it, someone joining is given it, and it is no edit', async () => {
  const { live, ann, ben } = await twoInSession();
  assert.deepEqual(ben.key.from, [null], 'joining takes the session\'s, which nobody just changed');
  choose(ben, 'D', 'dorian');
  await live.deliver();
  assert.deepEqual(ann.key.now, { key: 'D', scale: 'dorian' });
  assert.deepEqual(ann.key.from, ['ben']);
  assert.equal(ann.store.canUndo?.() ?? false, false);
  const cat = live.browser('cat');
  cat.key.now = { key: 'F#', scale: 'major' };
  await live.deliver();
  assert.deepEqual(cat.key.now, { key: 'D', scale: 'dorian' });
});

test('two people changing the key at once end in the same one, the room\'s last', async () => {
  const { live, ann, ben } = await twoInSession();
  choose(ann, 'E', 'minor');
  choose(ben, 'G', 'major');
  await live.deliver();
  assert.deepEqual([ann.key.now, ben.key.now], [{ key: 'G', scale: 'major' }, { key: 'G', scale: 'major' }]);
  choose(ann, 'A', 'blues');
  await live.deliver();
  assert.deepEqual(ben.key.now, { key: 'A', scale: 'blues' });
  assert.equal(readKey({ key: 'H', scale: 'major' }), null);
  assert.equal(readKey({ key: 'C', scale: 'toString' }), null);
});

test('playing alone sends nothing, and only what could be played is taken from someone else', async () => {
  const live = room();
  const ann = live.browser('ann', setup());
  await live.deliver();
  ann.session.sendJam({ kind: 'note', lane: 1, note: 'C4', velocity: 1, on: true });
  assert.deepEqual(ann.sent.filter(message => message.kind === 'jam'), []);
  assert.equal(readJam({ kind: 'note', lane: 9, note: 'C4', velocity: 1, on: true }), null, 'a lane that cannot exist');
  assert.equal(readJam({ kind: 'note', lane: 1, note: '<script>', velocity: 1, on: true }), null, 'not a note');
  assert.equal(readJam({ kind: 'hit', drum: 'cowbell', velocity: 1 }), null, 'not a drum');
  assert.deepEqual(readJam({ kind: 'hit', drum: 'kick', velocity: 7 }), { kind: 'hit', drum: 'kick', velocity: 1 }, 'a strength is held to 0 to 1');
});

async function threeLanes() {
  const session = await twoInSession();
  for (const lane of [2, 3]) ok(session.ann.store.createLane(lane));
  session.live.tick();
  await session.live.deliver();
  return session;
}
const active = (store: LocalProjectService, lane: number) => (store.snapshot() as any).synths.find((synth: any) => synth.synthId === lane).pattern.steps.map((step: any) => Boolean(step.active));
function writeNote(store: LocalProjectService, lane: number, step: number) {
  const pattern = (store.snapshot() as any).synths.find((synth: any) => synth.synthId === lane).pattern;
  return store.writePattern(lane, pattern.id, { steps: pattern.steps.map((entry: any, at: number) => (at === step ? { ...entry, active: true, note: 'C4' } : entry)) });
}
const holder = (browser: Browser, part: string) => browser.session.status().locks[part]?.user;

test('a locked lane is changed only by who holds it, until they let it go', async () => {
  const { live, ann, ben } = await threeLanes();
  ann.session.lock('synth-2', true);
  await live.deliver();
  assert.equal(holder(ann, 'synth-2'), 'ann');
  assert.equal(holder(ben, 'synth-2'), 'ann');
  const refused = ben.store.setSynthParams(2, { gain: .3 });
  assert.deepEqual(refused, { ok: false, status: 409, error: 'Synth 2 is locked by ann.' });
  assert.deepEqual(ben.refused, ['Synth 2 is locked by ann.']);
  assert.equal(ben.store.setSynthMix(2, { muted: true }).ok, false);
  ok(ben.store.setSynthParams(1, { gain: .4 }));
  ok(ben.store.setTempo(133));
  ok(ann.store.setSynthParams(2, { gain: .6 }));
  live.tick();
  await live.deliver();
  assert.deepEqual(shape(ben.store), shape(ann.store));
  ann.session.lock('synth-2', false);
  await live.deliver();
  ok(ben.store.setSynthParams(2, { gain: .3 }));
  live.tick();
  await live.deliver();
  assert.deepEqual(shape(ben.store), shape(ann.store));
});

test('two people locking the drums at once: the room\'s first has them everywhere', async () => {
  const { live, ann, ben } = await threeLanes();
  ben.session.lock('drums', true);
  ann.session.lock('drums', true);
  await live.deliver();
  assert.equal(holder(ann, 'drums'), 'ben');
  assert.equal(holder(ben, 'drums'), 'ben');
  // Only the holder can let go.
  ann.session.lock('drums', false);
  await live.deliver();
  assert.equal(holder(ben, 'drums'), 'ben');
  assert.equal(ann.store.setDrumStep('kick', 1, true).ok, false);
  assert.equal(ann.store.setDrumSwing(.4).ok, false);
});

test('an edit that crosses with a lock counts, and both browsers end the same', async () => {
  const { live, ann, ben } = await threeLanes();
  ann.session.lock('synth-2', true);
  ok(writeNote(ben.store, 2, 3));
  live.tick();
  await live.deliver();
  assert.equal(active(ann.store, 2)[3], true);
  assert.deepEqual(shape(ben.store), shape(ann.store));
});

test('what would change every lane is refused while someone else holds one', async () => {
  const { live, ann, ben } = await threeLanes();
  const first = ann.store.openSceneId();
  ok(ann.store.createScene({ empty: true }));
  live.tick();
  await live.deliver();
  ann.session.lock('synth-2', true);
  await live.deliver();
  for (const op of [{ type: 'scene.delete', sceneId: first }, { type: 'scene.signature', signature: '3/4' }, { type: 'scene.replace' }] as const) {
    const answer = ben.store.apply(op);
    assert.equal(answer.ok, false, op.type);
  }
  assert.match(ben.refused[0], /Synth 2, which ann has locked/);
  ok(ann.store.apply({ type: 'scene.signature', signature: '3/4' }));
});

test('undo by someone else leaves a locked lane as it is, in every browser', async () => {
  const { live, ann, ben } = await threeLanes();
  ok(writeNote(ben.store, 2, 0));
  await Promise.resolve();
  ok(ben.store.setDrumStep('kick', 5, true));
  live.tick();
  await live.deliver();
  ann.session.lock('synth-2', true);
  await live.deliver();
  ok(writeNote(ann.store, 2, 7));
  ok(ann.store.setSynthParams(2, { gain: .25 }));
  live.tick();
  await live.deliver();
  // Ben takes back the kick, and then what was a note on Ann's lane.
  assert.ok(ben.store.undo());
  assert.ok(ben.store.undo());
  // Another of Ann's edits is on its way while he does.
  ok(writeNote(ann.store, 2, 9));
  live.tick();
  await live.deliver();
  live.tick();
  await live.deliver();
  assert.equal(kick(ann.store)[5], false, 'his own edit is undone');
  for (const store of [ann.store, ben.store]) assert.deepEqual([0, 7, 9].map(step => active(store, 2)[step]), [true, true, true]);
  assert.deepEqual(shape(ben.store), shape(ann.store));
});

test('an edit ordered before someone else\'s undo stays on a locked lane', async () => {
  const { live, ann, ben } = await threeLanes();
  ann.session.lock('synth-2', true);
  await live.deliver();
  ok(ben.store.setDrumStep('kick', 5, true));
  live.tick();
  await live.deliver();
  ok(writeNote(ann.store, 2, 9));
  live.tick();
  assert.ok(ben.store.undo());
  await live.deliver();
  for (const store of [ann.store, ben.store]) assert.equal(active(store, 2)[9], true);
  assert.deepEqual(shape(ben.store), shape(ann.store));
});

test('an undo that would add or remove a scene waits for the lock', async () => {
  const { live, ann, ben } = await threeLanes();
  ok(ben.store.createScene({ empty: true }));
  live.tick();
  await live.deliver();
  ann.session.lock('drums', true);
  await live.deliver();
  assert.equal(ben.store.undo(), false);
  assert.match(ben.refused[0], /Drums, which ann has locked/);
  ann.session.lock('drums', false);
  await live.deliver();
  assert.equal(ben.store.undo(), true);
});

test('someone joining is told who holds what, and a lock ends when its holder leaves', async () => {
  const { live, ann, ben } = await threeLanes();
  ben.session.lock('drums', true);
  await live.deliver();
  const cat = live.browser('cat');
  // Made on her own copy, before she could know.
  ok(cat.store.setDrumStep('kick', 11, true));
  await live.deliver();
  live.tick();
  await live.deliver();
  assert.equal(holder(cat, 'drums'), 'ben');
  assert.equal(kick(ann.store)[11], false);
  assert.deepEqual(shape(cat.store), shape(ann.store));
  ben.session.close();
  await live.deliver();
  for (const browser of [ann, cat]) assert.equal(holder(browser, 'drums'), undefined);
  ok(cat.store.setDrumStep('kick', 11, true));
  ok(ben.store.setDrumStep('kick', 1, true));
});

test('removing a lane lets its lock go', async () => {
  const { live, ann, ben } = await threeLanes();
  ann.session.lock('synth-3', true);
  await live.deliver();
  ok(ann.store.removeLane(3));
  live.tick();
  await live.deliver();
  assert.equal(holder(ben, 'synth-3'), undefined);
  assert.equal(holder(ann, 'synth-3'), undefined);
});

test('a browser from before there were locks cannot change a locked part', async () => {
  const { live, ann, ben } = await threeLanes();
  ann.session.lock('synth-2', true);
  await live.deliver();
  const scene = ann.store.openSceneId(), before = shape(ann.store);
  ann.receive(JSON.stringify({ t: 'op', n: 90, from: 'ben', edits: [{ op: { type: 'synth.params', synthId: 2, patch: { gain: .1 } }, scene }] }));
  await ann.session.settled();
  assert.deepEqual(shape(ann.store), before);
  const project = ben.store.exportProject() as any;
  project.project.synths[1].synthParams.gain = .1;
  project.project.tempo = 99;
  ann.receive(JSON.stringify({ t: 'replace', n: 91, from: 'ben', project }));
  await ann.session.settled();
  assert.deepEqual({ ...(shape(ann.store) as any), tempo: 0 }, { ...(before as any), tempo: 0 });
  assert.equal(ann.store.getTempo().tempo, 99);
});
