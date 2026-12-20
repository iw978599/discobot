import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_RACKS, MAX_RACK_BYTES, MAX_SHARED_WITH, handle, liveTarget, type Env } from '../src/index.ts';
import { createLocalDatabase } from '../src/localDatabase.ts';

// The contract Discobot Rack is built to: docs/RACK_API.md.
const PASSWORD = 'correct horse battery';
const OWNER_INVITE = 'owner-bootstrap-secret';
const ONE = '11111111-1111-4111-8111-111111111111';
const TWO = '22222222-2222-4222-8222-222222222222';
const rack = (knob = 0) => ({ version: 1, modules: [{ id: 'm1', type: 'oscillator', knobs: { tune: knob } }], cables: [] });
const project = (tempo: number) => ({ format: 'discobot-project', formatVersion: 1, project: { tempo } });

async function api() {
  const env: Env = { DB: createLocalDatabase(), ALLOWED_ORIGINS: '', OWNER_INVITE };
  const now = { value: 1_700_000_000_000 };
  const call = async (method: string, path: string, body?: unknown, token?: string) => {
    const response = await handle(new Request(`https://api.example${path}`, {
      method, headers: token ? { Authorization: `Bearer ${token}` } : {}, body: body === undefined ? undefined : JSON.stringify(body),
    }), env, now.value++);
    return { status: response.status, data: await response.json() as Record<string, any> };
  };
  const ian = (await call('POST', '/signup', { username: 'Ian', password: PASSWORD, invite: OWNER_INVITE })).data.token as string;
  const join = async (username: string) => {
    const invite = (await call('POST', '/invites', {}, ian)).data.code;
    return (await call('POST', '/signup', { username, password: PASSWORD, invite })).data.token as string;
  };
  return { env, call, ian, join };
}

test('a rack is saved, listed, opened and deleted, and an overtaken save is refused', async () => {
  const { call, ian } = await api();
  assert.equal((await call('GET', '/racks')).status, 401);
  assert.deepEqual(await call('GET', '/racks', undefined, ian), { status: 200, data: { racks: [] } });
  assert.deepEqual(await call('PUT', `/racks/${ONE}`, { name: ' Drone ', baseRevision: 0, rack: rack(1) }, ian), { status: 201, data: { revision: 1 } });
  assert.deepEqual(await call('PUT', `/racks/${ONE}`, { name: 'Drone', baseRevision: 1, rack: rack(2) }, ian), { status: 200, data: { revision: 2 } });
  assert.equal((await call('PUT', `/racks/${TWO}`, { name: 'Bells', baseRevision: 0, rack: rack(3) }, ian)).status, 201);

  const opened = (await call('GET', `/racks/${ONE}`, undefined, ian)).data;
  assert.deepEqual(Object.keys(opened).sort(), ['id', 'name', 'rack', 'revision', 'updatedAt']);
  assert.deepEqual([opened.id, opened.name, opened.revision, opened.rack], [ONE, 'Drone', 2, rack(2)]);
  const listed = (await call('GET', '/racks', undefined, ian)).data.racks;
  assert.deepEqual(listed.map((entry: any) => entry.name), ['Bells', 'Drone'], 'newest first');
  assert.deepEqual(Object.keys(listed[0]).sort(), ['deleted', 'id', 'name', 'revision', 'updatedAt'], 'nothing about sharing until it is shared');

  // A save, and a delete, name the revision they are based on.
  assert.deepEqual(await call('PUT', `/racks/${ONE}`, { name: 'Drone', baseRevision: 1, rack: rack(9) }, ian), { status: 409, data: { error: 'This rack was changed somewhere else.', revision: 2 } });
  assert.equal((await call('PUT', `/racks/${ONE}`, { name: 'Drone', baseRevision: 0, rack: rack(9) }, ian)).status, 409, 'a first save of one that is there');
  assert.deepEqual((await call('PUT', `/racks/${TWO.replace(/2/g, '3')}`, { name: 'x', baseRevision: 4, rack: rack() }, ian)).data.revision, 0, 'or a later save of one that is not');
  assert.deepEqual(await call('POST', `/racks/${ONE}/delete`, { baseRevision: 1 }, ian), { status: 409, data: { error: 'This rack was changed somewhere else.', revision: 2 } });
  assert.deepEqual(await call('POST', `/racks/${ONE}/delete`, { baseRevision: 2 }, ian), { status: 200, data: { ok: true } });
  assert.equal((await call('POST', `/racks/${ONE}/delete`, { baseRevision: 2 }, ian)).status, 200, 'deleting twice is harmless');
  assert.equal((await call('GET', `/racks/${ONE}`, undefined, ian)).status, 404);
  const marker = (await call('GET', '/racks', undefined, ian)).data.racks.find((entry: any) => entry.id === ONE);
  assert.deepEqual([marker.deleted, marker.revision], [true, 3], 'a marker stays, so other browsers learn of it');
  assert.equal((await call('PUT', `/racks/${ONE}`, { name: 'Drone', baseRevision: 3, rack: rack(4) }, ian)).data.revision, 4, 'and it can be saved again on top of that');
});

test('a deleted rack leaves nothing of itself behind', async () => {
  const { env, call, ian } = await api();
  await call('PUT', `/racks/${ONE}`, { name: 'Drone', baseRevision: 0, rack: rack() }, ian);
  await call('POST', `/racks/${ONE}/delete`, { baseRevision: 1 }, ian);
  assert.deepEqual(await env.DB.prepare('SELECT data, deleted FROM racks').first<{ data: string; deleted: number }>().then(row => ({ ...row })), { data: '', deleted: 1 });
});

test('only a rack is taken, of up to 400 KB, and up to 100 of them, counted apart from projects', async () => {
  const { env, call, ian } = await api();
  const put = (value: unknown, name = 'x', id = ONE) => call('PUT', `/racks/${id}`, { name, baseRevision: 0, rack: value }, ian);
  for (const wrong of [undefined, null, 'rack', [], {}, { ...rack(), version: 0 }, { ...rack(), version: 1001 }, { ...rack(), version: 1.5 }, { ...rack(), version: '1' },
    { version: 1, modules: [] }, { version: 1, cables: [] }, { version: 1, modules: {}, cables: [] }, project(120)]) {
    assert.deepEqual(await put(wrong), { status: 400, data: { error: 'That is not a rack.' } }, JSON.stringify(wrong));
  }
  assert.equal((await put(rack(), '  ')).status, 400, 'a rack has a name');
  assert.equal((await put(rack(), 'x', 'not-an-id')).status, 404);
  assert.equal((await put({ ...rack(), pad: 'x'.repeat(MAX_RACK_BYTES) })).status, 413);
  assert.equal((await put({ ...rack(), pad: 'x'.repeat(MAX_RACK_BYTES + 5000) })).status, 413);
  assert.equal((await put({ version: 1000, modules: ['anything'], cables: [7], extra: { kept: true } })).status, 201, 'nothing further in is looked at');
  assert.deepEqual((await call('GET', `/racks/${ONE}`, undefined, ian)).data.rack, { version: 1000, modules: ['anything'], cables: [7], extra: { kept: true } });

  const { id: owner } = (await env.DB.prepare('SELECT id FROM users').first<{ id: string }>())!;
  const fill = (n: number) => env.DB.prepare('INSERT INTO racks (owner_id, id, name, revision, updated_at, deleted, data) VALUES (?, ?, ?, 1, 1, 0, ?)').bind(owner, `fill-${n}`, 'x', '{}').run();
  for (let n = 1; n < MAX_RACKS; n++) await fill(n);
  const full = await put(rack(), 'x', TWO);
  assert.equal(full.status, 507);
  assert.match(full.data.error, /up to 100 racks/);
  assert.equal((await call('PUT', `/projects/${TWO}`, { name: 'Song', baseRevision: 0, project: project(120) }, ian)).status, 201, 'projects have a hundred of their own');
  assert.equal((await call('POST', `/racks/${ONE}/delete`, { baseRevision: 1 }, ian)).status, 200);
  assert.equal((await put(rack(), 'x', TWO)).status, 201, 'a deleted one is not counted');
});

test('a shared rack is opened and saved by the people it is shared with, and by nobody else', async () => {
  const { call, ian, join } = await api();
  const dana = await join('Dana'), eve = await join('Eve');
  for (const [id, name] of [[ONE, 'Drone'], [TWO, 'Private']]) await call('PUT', `/racks/${id}`, { name, baseRevision: 0, rack: rack(1) }, ian);

  assert.equal((await call('POST', `/racks/${ONE}/share`, { username: 'nobody-here' }, ian)).status, 404);
  assert.equal((await call('POST', `/racks/${ONE}/share`, { username: 'ian' }, ian)).status, 400);
  assert.equal((await call('POST', `/racks/${ONE}/share`, { username: 'eve' }, dana)).status, 404, 'it is not Dana\'s to share');
  assert.deepEqual(await call('POST', `/racks/${ONE}/share`, { username: ' DANA ' }, ian), { status: 200, data: { ok: true } });
  assert.deepEqual(await call('GET', `/racks/${ONE}/sharing`, undefined, ian), { status: 200, data: { members: ['Dana'] } });

  const list = (await call('GET', '/shared-racks', undefined, dana)).data.racks;
  assert.deepEqual(Object.keys(list[0]).sort(), ['id', 'name', 'owner', 'revision', 'savedBy', 'updatedAt']);
  assert.deepEqual(list.map((entry: any) => [entry.owner, entry.id, entry.name, entry.revision, entry.savedBy]), [['Ian', ONE, 'Drone', 1, 'Ian']]);
  const opened = (await call('GET', `/shared-racks/ian/${ONE}`, undefined, dana)).data;
  assert.deepEqual(Object.keys(opened).sort(), ['id', 'name', 'rack', 'revision', 'updatedAt']);
  assert.deepEqual(opened.rack, rack(1));

  // What someone without access gets: the same whether or not there is such a rack.
  assert.equal((await call('GET', '/shared-racks')).status, 401);
  assert.deepEqual((await call('GET', '/shared-racks', undefined, eve)).data.racks, []);
  const none = await call('GET', `/shared-racks/ian/${ONE.replace(/1/g, '9')}`, undefined, eve);
  assert.deepEqual(none, { status: 404, data: { error: 'That rack is not shared with you.' } });
  assert.deepEqual(await call('GET', `/shared-racks/ian/${ONE}`, undefined, eve), none);
  assert.equal((await call('GET', `/shared-racks/ian/${TWO}`, undefined, dana)).status, 404, 'sharing one shares only that one');
  assert.equal((await call('GET', `/racks/${ONE}`, undefined, dana)).status, 404);
  assert.equal((await call('GET', `/racks/${ONE}/sharing`, undefined, dana)).status, 404);
  assert.equal((await call('PUT', `/shared-racks/ian/${ONE}`, { name: 'x', baseRevision: 1, rack: rack() }, eve)).status, 404);

  // A save names the revision it is based on, whoever makes it.
  assert.deepEqual(await call('PUT', `/shared-racks/IAN/${ONE}`, { name: 'Drone', baseRevision: 1, rack: rack(5) }, dana), { status: 200, data: { revision: 2 } });
  assert.deepEqual(await call('PUT', `/racks/${ONE}`, { name: 'Drone', baseRevision: 1, rack: rack(6) }, ian), { status: 409, data: { error: 'This rack was changed somewhere else.', revision: 2 } });
  assert.equal((await call('PUT', `/shared-racks/ian/${ONE}`, { name: 'Drone', baseRevision: 1, rack: rack(6) }, dana)).data.revision, 2);
  assert.equal((await call('PUT', `/shared-racks/ian/${ONE}`, { name: 'Drone', baseRevision: 2, rack: project(1) }, dana)).status, 400);
  const mine = (await call('GET', '/racks', undefined, ian)).data.racks.find((entry: any) => entry.id === ONE);
  assert.deepEqual([mine.sharedWith, mine.savedBy], [1, 'Dana']);

  // Only its owner can delete it.
  await call('POST', `/racks/${ONE}/delete`, { baseRevision: 2 }, dana);
  assert.equal((await call('POST', `/shared-racks/ian/${ONE}/delete`, { baseRevision: 2 }, dana)).status, 404);
  assert.deepEqual((await call('GET', `/racks/${ONE}`, undefined, ian)).data.rack, rack(5));
});

test('sharing a rack ends when it is unshared, left or deleted, and eight people is the most', async () => {
  const { call, ian, join } = await api();
  const dana = await join('Dana'), eve = await join('Eve');
  for (const id of [ONE, TWO]) {
    await call('PUT', `/racks/${id}`, { name: id === ONE ? 'One' : 'Two', baseRevision: 0, rack: rack() }, ian);
    for (const username of ['dana', 'eve']) await call('POST', `/racks/${id}/share`, { username }, ian);
  }
  const sharedWith = async (token: string) => (await call('GET', '/shared-racks', undefined, token)).data.racks.map((entry: any) => entry.name).sort();
  assert.deepEqual(await sharedWith(dana), ['One', 'Two']);
  assert.deepEqual(await call('POST', `/racks/${ONE}/unshare`, { username: 'dana' }, ian), { status: 200, data: { ok: true } });
  assert.deepEqual([await sharedWith(dana), await sharedWith(eve)], [['Two'], ['One', 'Two']]);
  assert.deepEqual(await call('POST', `/shared-racks/ian/${TWO}/leave`, {}, dana), { status: 200, data: { ok: true } });
  assert.deepEqual([await sharedWith(dana), await sharedWith(eve)], [[], ['One', 'Two']]);
  await call('POST', `/racks/${TWO}/delete`, { baseRevision: 1 }, ian);
  await call('PUT', `/racks/${TWO}`, { name: 'Two', baseRevision: 2, rack: rack() }, ian);
  assert.deepEqual(await sharedWith(eve), ['One'], 'one made again does not come back shared');

  for (let index = 0; index < MAX_SHARED_WITH; index++) {
    await join(`friend${index}`);
    assert.equal((await call('POST', `/racks/${TWO}/share`, { username: `friend${index}` }, ian)).status, 200);
  }
  const refused = await call('POST', `/racks/${TWO}/share`, { username: 'dana' }, ian);
  assert.deepEqual(refused, { status: 409, data: { error: 'A rack can be shared with up to 8 people.' } });
});

test('racks and projects never appear in each other\'s answers, even with the same id', async () => {
  const { call, ian, join } = await api();
  const dana = await join('Dana');
  await call('PUT', `/racks/${ONE}`, { name: 'A rack', baseRevision: 0, rack: rack() }, ian);
  assert.deepEqual((await call('GET', '/projects', undefined, ian)).data, { projects: [] });
  assert.equal((await call('GET', `/projects/${ONE}`, undefined, ian)).status, 404);
  assert.equal((await call('POST', `/projects/${ONE}/share`, { username: 'dana' }, ian)).status, 404);

  await call('PUT', `/projects/${ONE}`, { name: 'A song', baseRevision: 0, project: project(120) }, ian);
  await call('PUT', `/projects/${TWO}`, { name: 'Another', baseRevision: 0, project: project(90) }, ian);
  assert.equal((await call('GET', `/racks/${TWO}`, undefined, ian)).status, 404);
  assert.deepEqual((await call('GET', '/racks', undefined, ian)).data.racks.map((entry: any) => entry.name), ['A rack']);
  assert.deepEqual((await call('GET', '/projects', undefined, ian)).data.projects.map((entry: any) => entry.name).sort(), ['A song', 'Another']);

  // Sharing one does not share the other.
  await call('POST', `/racks/${ONE}/share`, { username: 'dana' }, ian);
  assert.deepEqual((await call('GET', '/shared', undefined, dana)).data, { projects: [] });
  assert.equal((await call('GET', `/shared/ian/${ONE}`, undefined, dana)).status, 404);
  assert.deepEqual((await call('GET', `/projects/${ONE}/sharing`, undefined, ian)).data.members, []);
  await call('POST', `/projects/${TWO}/share`, { username: 'dana' }, ian);
  assert.deepEqual((await call('GET', '/shared-racks', undefined, dana)).data.racks.map((entry: any) => entry.name), ['A rack']);
  assert.equal((await call('GET', `/shared-racks/ian/${TWO}`, undefined, dana)).status, 404);

  // Nor does deleting one touch the other.
  await call('POST', `/racks/${ONE}/delete`, { baseRevision: 1 }, ian);
  assert.equal((await call('GET', `/projects/${ONE}`, undefined, ian)).data.project.project.tempo, 120);
});

test('deleting an account deletes its racks and their shares', async () => {
  const { env, call, ian, join } = await api();
  const dana = await join('Dana');
  await join('Eve');
  await call('PUT', `/racks/${ONE}`, { name: 'Ian\'s', baseRevision: 0, rack: rack() }, ian);
  await call('PUT', `/racks/${TWO}`, { name: 'Dana\'s', baseRevision: 0, rack: rack() }, dana);
  await call('POST', `/racks/${ONE}/share`, { username: 'dana' }, ian);
  await call('POST', `/racks/${ONE}/share`, { username: 'eve' }, ian);
  await call('POST', `/racks/${TWO}/share`, { username: 'eve' }, dana);
  await call('PUT', `/shared-racks/ian/${ONE}`, { name: 'Ian\'s', baseRevision: 1, rack: rack() }, dana);
  assert.equal((await call('POST', '/account/delete', { password: PASSWORD }, dana)).status, 200);
  const rows = async (sql: string) => (await env.DB.prepare(sql).all<{ n: string }>()).results.map(row => row.n);
  assert.deepEqual(await rows('SELECT id AS n FROM racks'), [ONE]);
  assert.deepEqual(await rows('SELECT rack_id AS n FROM rack_shares'), [ONE], 'only Eve\'s share of Ian\'s is left');
  assert.deepEqual((await call('GET', `/racks/${ONE}/sharing`, undefined, ian)).data.members, ['Eve']);
  assert.equal((await call('GET', '/racks', undefined, ian)).data.racks[0].savedBy, 'Ian', 'whoever saved it last is gone');
});

test('a rack\'s room is open to its owner and the people it is shared with, and is never a project\'s', async () => {
  const { env, call, ian, join } = await api();
  const dana = await join('Dana'), eve = await join('Eve');
  const ask = (path: string, token?: string, upgrade = true) => new Request(`https://api.example${path}`, {
    headers: { ...(upgrade ? { Upgrade: 'websocket' } : {}), ...(token ? { 'Sec-WebSocket-Protocol': `discobot, ${token}` } : {}) },
  });
  const refused = async (path: string, token?: string, upgrade = true) => {
    try { await liveTarget(ask(path, token, upgrade), env, 1_700_000_001_000); return 0; } catch (error) { return (error as { status: number }).status; }
  };
  const path = `/live-racks/ian/${ONE}`;
  await call('PUT', `/projects/${ONE}`, { name: 'A song', baseRevision: 0, project: project(120) }, ian);
  await call('POST', `/projects/${ONE}/share`, { username: 'eve' }, ian);
  assert.equal(await refused(path, ian), 404, 'a project of that id is not a rack');
  await call('PUT', `/racks/${ONE}`, { name: 'A rack', baseRevision: 0, rack: rack() }, ian);
  await call('POST', `/racks/${ONE}/share`, { username: 'dana' }, ian);

  const at = 1_700_000_001_000;
  const owner = await liveTarget(ask(path, ian), env, at), member = await liveTarget(ask(`/live-racks/IAN/${ONE}`, dana), env, at);
  const song = await liveTarget(ask(`/live/ian/${ONE}`, ian), env, at);
  assert.deepEqual([owner.user, member.user], ['Ian', 'Dana']);
  assert.equal(owner.room, member.room);
  assert.notEqual(owner.room, song.room, 'the same id, and two rooms');
  assert.equal(await refused(path, eve), 404, 'Eve has the project, not the rack');
  assert.equal(await refused(`/live/ian/${ONE}`, dana), 404, 'and Dana the rack, not the project');
  assert.equal(await refused(path), 401);
  assert.equal(await refused(path, 'not-a-session'), 401);
  assert.equal(await refused(path, ian, false), 426);
  assert.equal(await refused(`${path}/more`, ian), 404);

  // The room is asked for by that name, is told who is there, and never sees the token.
  assert.equal((await handle(ask(path, dana), env, at)).status, 503, 'a server without the rooms says so');
  const reached: Array<{ name: unknown; request: Request }> = [];
  const rooms: Env = { ...env, LIVE: { idFromName: name => name, get: name => ({ fetch: async request => { reached.push({ name, request }); return new Response('joined'); } }) } };
  assert.equal((await handle(ask(`${path}?was=abc`, dana), rooms, at)).status, 200);
  assert.equal(reached[0].name, owner.room);
  assert.equal(reached[0].request.headers.get('X-Live-User'), 'Dana');
  assert.equal(new URL(reached[0].request.url).searchParams.get('was'), 'abc');
  assert.ok(![...reached[0].request.headers.values()].join().includes(dana));
  await call('POST', `/racks/${ONE}/delete`, { baseRevision: 1 }, ian);
  assert.equal(await refused(path, ian), 404, 'a deleted rack has no room');
});
