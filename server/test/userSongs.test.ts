import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle, type Env } from '../src/index.ts';
import { createLocalDatabase } from '../src/localDatabase.ts';

const PASSWORD = 'correct horse battery';
const OWNER_INVITE = 'owner-bootstrap-secret';
const ORIGIN = 'https://iw978599.github.io';
const FIRST = '11111111-1111-4111-8111-111111111111';
const SECOND = '22222222-2222-4222-8222-222222222222';
const THIRD = '33333333-3333-4333-8333-333333333333';
const file = (tempo: number) => ({ format: 'discobot-project', formatVersion: 1, project: { tempo } });

// The API with Ian, who owns it, and Dana whom he invited. `clock` is the time each call is made at.
async function api() {
  const env: Env = { DB: createLocalDatabase(), ALLOWED_ORIGINS: ORIGIN, OWNER_INVITE };
  const clock = { now: 1_700_000_000_000 };
  const call = async (method: string, path: string, body?: unknown, token?: string, origin = ORIGIN) => {
    const response = await handle(new Request(`https://api.example${path}`, {
      method, headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body),
    }), env, clock.now);
    return { status: response.status, text: await response.clone().text(), data: await response.json() as Record<string, any>, headers: response.headers };
  };
  const ian = (await call('POST', '/signup', { username: 'Ian', password: PASSWORD, invite: OWNER_INVITE })).data.token as string;
  const invite = (await call('POST', '/invites', {}, ian)).data.code;
  const dana = (await call('POST', '/signup', { username: 'Disco_Dana', password: PASSWORD, invite })).data.token as string;
  const publish = async (token: string, projectId: string, title: string) => {
    clock.now += 60_000;
    return (await call('POST', '/songs', { projectId, title, project: file(120) }, token)).data.code as string;
  };
  return { env, call, clock, ian, dana, publish };
}

test('anyone can read the list of songs one person has published, and nothing else about them', async () => {
  const { call, clock, ian, dana, publish } = await api();
  await call('PUT', `/projects/${THIRD}`, { name: 'Private Sketch', baseRevision: 0, project: file(77) }, dana);
  const first = await publish(dana, FIRST, 'Night Drive');
  const second = await publish(dana, SECOND, 'Morning After');
  const other = await publish(ian, FIRST, 'Somebody Else');

  const page = await call('GET', '/users/Disco_Dana/songs');
  assert.equal(page.status, 200, 'no account is needed');
  assert.equal(page.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.deepEqual(page.data, {
    author: 'Disco_Dana',
    songs: [
      { code: second, title: 'Morning After', updatedAt: 1_700_000_000_000 + 120_000 },
      { code: first, title: 'Night Drive', updatedAt: 1_700_000_000_000 + 60_000 },
    ],
  }, 'the newest first, and each song is its code, title and time and nothing more');
  assert.doesNotMatch(page.text, /Private Sketch|projectId|createdAt|owner|invite|1700000000000[,}]/, 'no project ids, private projects, join date or anything else about the account');
  assert.deepEqual((await call('GET', '/users/disco_dana/songs')).data, page.data, 'the name is matched whatever its capitals');
  assert.deepEqual((await call('GET', '/users/Disco_Dana/songs', undefined, ian)).data, page.data, 'signed in or not, the answer is the same');
  assert.deepEqual((await call('GET', '/users/ian/songs')).data.songs.map((song: any) => song.code), [other], 'one person\'s list holds only their songs');

  // Publishing again moves a song to the top and keeps its code.
  clock.now += 60_000;
  await call('POST', '/songs', { projectId: FIRST, title: 'Night Drive II', project: file(90) }, dana);
  assert.deepEqual((await call('GET', '/users/Disco_Dana/songs')).data.songs.map((song: any) => [song.code, song.title]), [[first, 'Night Drive II'], [second, 'Morning After']]);

  // Unpublishing takes a song off the list, and the last one leaves the same answer as nobody at all.
  assert.equal((await call('POST', `/songs/${first}/delete`, {}, dana)).status, 200);
  assert.deepEqual((await call('GET', '/users/Disco_Dana/songs')).data.songs.map((song: any) => song.code), [second]);
  assert.equal((await call('POST', `/songs/${second}/delete`, {}, dana)).status, 200);
  const none = await call('GET', '/users/Disco_Dana/songs');
  const nobody = await call('GET', '/users/Nobody_Here/songs');
  assert.deepEqual([none.status, none.text], [200, '{"songs":[]}']);
  assert.deepEqual([nobody.status, nobody.text], [none.status, none.text], 'an account with nothing published cannot be told from a username nobody has');
  assert.deepEqual([...none.headers].sort(), [...nobody.headers].sort());

  await publish(dana, FIRST, 'Back Again');
  assert.equal((await call('POST', '/account/delete', { password: PASSWORD }, dana)).status, 200);
  assert.equal((await call('GET', '/users/Disco_Dana/songs')).text, '{"songs":[]}', 'a deleted account lists nothing');
});

test('the list of songs is read-only, takes only a username, and answers only the app', async () => {
  const { call, ian, publish } = await api();
  await publish(ian, FIRST, 'Night Drive');

  for (const name of ['ab', 'x'.repeat(21), '-ian', 'ian%20', '%27%20OR%201=1--', 'Ian%25', '_']) {
    const answer = await call('GET', `/users/${name}/songs`);
    assert.deepEqual([answer.status, answer.text], [200, '{"songs":[]}'], `${name} is not a username and lists nothing`);
  }
  assert.equal((await call('POST', '/users/Ian/songs', {})).status, 404);
  assert.equal((await call('PUT', '/users/Ian/songs', {}, ian)).status, 404);
  assert.equal((await call('GET', '/users/Ian')).status, 404, 'there is no page about a person');
  assert.equal((await call('GET', '/users')).status, 404, 'and no list of people');
  assert.equal((await call('GET', '/users/Ian/songs/extra')).status, 404);
  assert.equal((await call('GET', '/users/Ian/songs', undefined, undefined, 'https://evil.example')).status, 403);
});

test('a song can have a description, be left off the page, and be put in the publisher\'s order', async () => {
  const { call, clock, ian, dana, publish } = await api();
  const first = await publish(dana, FIRST, 'Night Drive');
  const second = await publish(dana, SECOND, 'Morning After');
  const other = await publish(ian, FIRST, 'Somebody Else');
  const codes = async () => (await call('GET', '/users/Disco_Dana/songs')).data.songs.map((song: any) => song.code);

  // A song starts with no description, listed and unplaced: newest first.
  assert.deepEqual(await codes(), [second, first]);
  assert.equal((await call('GET', `/songs/${first}`)).data.description, undefined);
  assert.deepEqual((await call('GET', '/songs', undefined, dana)).data.songs.map((song: any) => [song.code, song.description, song.listed]), [[second, '', true], [first, '', true]]);

  // Publishing with a description stores it trimmed and cut, as text; publishing again without one keeps it.
  clock.now += 60_000;
  const long = `  <b>${'x'.repeat(400)}\u0007  `;
  assert.equal((await call('POST', '/songs', { projectId: FIRST, title: 'Night Drive', description: long, project: file(120) }, dana)).status, 200);
  const stored = (await call('GET', `/songs/${first}`)).data.description as string;
  assert.equal(stored.length, 280);
  assert.ok(stored.startsWith('<b>xxx') && !stored.includes('\u0007'), 'kept as the text it is, trimmed, without control characters');
  clock.now += 60_000;
  await call('POST', '/songs', { projectId: FIRST, title: 'Night Drive', project: file(100) }, dana);
  assert.equal((await call('GET', `/songs/${first}`)).data.description, stored);
  assert.equal((await call('POST', '/songs', { projectId: FIRST, title: 'Night Drive', description: 7, project: file(100) }, dana)).status, 400);
  clock.now += 60_000;
  const fresh = await call('POST', '/songs', { projectId: THIRD, title: 'With Words', description: ' Slow one ', project: file(100) }, dana);
  assert.equal(fresh.status, 201);
  assert.equal((await call('GET', `/songs/${fresh.data.code}`)).data.description, 'Slow one');

  // Settings: the publisher's alone.
  const settings = (token: string | undefined, code: string, body: unknown) => call('POST', `/songs/${code}/settings`, body, token);
  assert.equal((await settings(dana, second, { description: 'Quiet one' })).status, 200);
  assert.equal((await call('GET', `/songs/${second}`)).data.description, 'Quiet one');
  assert.equal((await settings(dana, second, { description: '   ' })).status, 200);
  assert.equal((await call('GET', `/songs/${second}`)).data.description, undefined, 'a blank description clears it');
  assert.equal((await settings(ian, second, { description: 'mine now' })).status, 404, 'not the site owner either: it is the publisher\'s own words');
  assert.equal((await settings(undefined, second, { listed: false })).status, 401);
  assert.equal((await settings(dana, other, { listed: false })).status, 404, 'not someone else\'s song');
  assert.equal((await settings(dana, 'abcdefghij', { listed: false })).status, 404);
  assert.equal((await settings(dana, second, {})).status, 400);
  assert.equal((await settings(dana, second, { listed: 'no' })).status, 400);
  assert.equal((await settings(dana, second, { description: 5 })).status, 400);
  assert.equal((await call('GET', `/songs/${second}/settings`, undefined, dana)).status, 404);

  // Leaving a song off the page leaves its link working.
  assert.equal((await settings(dana, second, { listed: false })).status, 200);
  assert.deepEqual(await codes(), [fresh.data.code, first]);
  assert.equal((await call('GET', `/songs/${second}`)).status, 200);
  assert.equal((await call('GET', '/songs', undefined, dana)).data.songs.find((song: any) => song.code === second).listed, false, 'the publisher still sees it');
  assert.equal((await settings(dana, second, { listed: true })).status, 200);

  // Order: the publisher's list, then songs without a place, newest first.
  const order = (token: string | undefined, list: unknown) => call('POST', '/songs/order', { codes: list }, token);
  assert.equal((await order(dana, [first, second, fresh.data.code])).status, 200);
  assert.deepEqual(await codes(), [first, second, fresh.data.code]);
  assert.deepEqual((await call('GET', '/songs', undefined, dana)).data.songs.map((song: any) => song.code), [first, second, fresh.data.code]);
  assert.equal((await order(dana, [second])).status, 200);
  assert.deepEqual(await codes(), [second, fresh.data.code, first], 'the placed one first, the rest newest first');
  assert.equal((await order(dana, [first, other])).status, 404, 'a code that is not theirs');
  assert.equal((await order(dana, [first, first])).status, 400);
  assert.equal((await order(dana, 'abc')).status, 400);
  assert.equal((await order(dana, ['../x'])).status, 400);
  assert.equal((await order(dana, Array.from({ length: 51 }, () => first))).status, 400);
  assert.equal((await order(undefined, [first])).status, 401);
  assert.deepEqual(await codes(), [second, fresh.data.code, first], 'a refused order changes nothing');
  assert.deepEqual((await call('GET', '/users/ian/songs')).data.songs.map((song: any) => song.code), [other], 'and nobody else\'s page is touched');

  // The list shows a description and nothing more; a song without one has no such key.
  const page = (await call('GET', '/users/Disco_Dana/songs')).data.songs;
  assert.deepEqual(Object.keys(page.find((song: any) => song.code === fresh.data.code)).sort(), ['code', 'description', 'title', 'updatedAt']);
  assert.deepEqual(Object.keys(page.find((song: any) => song.code === second)).sort(), ['code', 'title', 'updatedAt']);

  // A person with only unlisted songs reads the same as nobody.
  for (const code of [second, first, fresh.data.code]) await settings(dana, code, { listed: false });
  const none = await call('GET', '/users/Disco_Dana/songs');
  const nobody = await call('GET', '/users/Nobody_Here/songs');
  assert.deepEqual([none.status, none.text], [200, '{"songs":[]}']);
  assert.deepEqual([nobody.status, nobody.text], [none.status, none.text]);
});
