import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_PROJECT_BYTES, MAX_RACK_BYTES, MAX_ROW_BYTES, handle, type Env } from '../src/index.ts';
import { MAX_MESSAGE } from '../src/live.ts';
import { createLocalDatabase } from '../src/localDatabase.ts';

// A fifteen-minute song is about 1,050,000 characters, and the owner asked for an account to hold it.
const PASSWORD = 'correct horse battery';
const ID = '11111111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222';
const project = (pad: string) => ({ format: 'discobot-project', formatVersion: 1, project: { name: 'Quote " and \\ and é', pad } });

async function api() {
  const env: Env = { DB: createLocalDatabase(), ALLOWED_ORIGINS: '', OWNER_INVITE: 'owner' };
  const call = async (method: string, path: string, body?: unknown, token?: string) => {
    const response = await handle(new Request(`https://api.example${path}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {}, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: response.status, type: response.headers.get('Content-Type'), cache: response.headers.get('Cache-Control'), data: await response.json() as Record<string, any> };
  };
  const ian = (await call('POST', '/signup', { username: 'Ian', password: PASSWORD, invite: 'owner' })).data.token as string;
  const invite = (await call('POST', '/invites', {}, ian)).data.code;
  const dana = (await call('POST', '/signup', { username: 'Dana', password: PASSWORD, invite })).data.token as string;
  return { call, ian, dana };
}

test('a project of over a million characters is saved, opened, shared and published, and comes back as it went', async () => {
  const { call, ian, dana } = await api();
  const large = project('x'.repeat(1_200_000));
  assert.equal((await call('PUT', `/projects/${ID}`, { name: 'Say "hi"', baseRevision: 0, project: large }, ian)).status, 201);
  const opened = await call('GET', `/projects/${ID}`, undefined, ian);
  assert.deepEqual([opened.status, opened.type, opened.cache], [200, 'application/json; charset=utf-8', 'no-store']);
  assert.deepEqual(Object.keys(opened.data), ['id', 'name', 'revision', 'updatedAt', 'project']);
  assert.deepEqual([opened.data.id, opened.data.name, opened.data.revision], [ID, 'Say "hi"', 1]);
  assert.deepEqual(opened.data.project, large);

  await call('POST', `/projects/${ID}/share`, { username: 'dana' }, ian);
  assert.deepEqual((await call('GET', `/shared/ian/${ID}`, undefined, dana)).data.project, large);
  assert.equal((await call('PUT', `/shared/ian/${ID}`, { name: 'Say', baseRevision: 1, project: large }, dana)).data.revision, 2);

  const { code } = (await call('POST', '/songs', { projectId: ID, title: 'Long "one"', project: large }, ian)).data;
  const page = (await call('GET', `/songs/${code}`)).data;
  assert.deepEqual(Object.keys(page), ['title', 'author', 'updatedAt', 'project']);
  assert.deepEqual([page.title, page.author, page.project], ['Long "one"', 'Ian', large]);
});

test('one past the limit is refused, in characters or in the bytes the database holds, and a rack\'s limit is as it was', async () => {
  const { call, ian } = await api();
  const put = (pad: string) => call('PUT', `/projects/${OTHER}`, { name: 'x', baseRevision: 0, project: project(pad) }, ian);
  assert.deepEqual([(await put('x'.repeat(MAX_PROJECT_BYTES))).status, (await put('x'.repeat(MAX_PROJECT_BYTES + 5000))).status], [413, 413]);
  // Under the characters, over the bytes: each of these is three.
  const wide = await put('\u266a'.repeat(700_000));
  assert.deepEqual([wide.status, wide.data.error], [413, 'This project is too large to sync.']);
  assert.ok(MAX_ROW_BYTES < 2_000_000 && MAX_MESSAGE > MAX_PROJECT_BYTES + 100_000, 'inside a row, and a live session can carry it');
  assert.equal(MAX_RACK_BYTES, 400_000, 'the rack is built to its own');
});
