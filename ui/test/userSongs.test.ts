import test from 'node:test';
import assert from 'node:assert/strict';
import { AccountError, account, readUserSongs, songsApi } from '../src/services/account.ts';
import { shortCode, userName, userUrl } from '../src/services/shareLink.ts';
import { handle, type Env } from '../../server/src/index.ts';
import { createLocalDatabase } from '../../server/src/localDatabase.ts';

const PASSWORD = 'correct horse battery';

test('a link to a person\'s page holds their username and nothing else', () => {
  const link = userUrl('Disco_Dana', 'https://example.test/discobot/#s=abcdefghij');
  assert.equal(link, 'https://example.test/discobot/#u=Disco_Dana');
  assert.equal(userName(new URL(link).hash), 'Disco_Dana');
  assert.equal(userName(''), null);
  assert.equal(userName('#s=abcdefghij'), null, 'a song link is not a person\'s page');
  assert.equal(shortCode(new URL(link).hash), null, 'and a person\'s page is not a song link');
  assert.equal(userName('#kids'), null);
  for (const hash of ['#u=', '#u=ab', `#u=${'x'.repeat(21)}`, '#u=../songs', '#u=a%20b', '#u=<b>hi</b>', '#u=-dana']) {
    assert.equal(userName(hash), '', `${hash} opens the page, with no name to ask the server about`);
  }
});

test('a list of songs from the server is treated as untrusted', () => {
  const code = 'abcdefghij';
  const read = readUserSongs({
    author: 'Disco_Dana', joined: 5, projects: 12,
    songs: [
      { code, title: 'Night Drive', updatedAt: 1_700_000_000_000, projectId: 'x', extra: true },
      { code: '../../etc', title: 'bad code' }, { code: 'ABCDEFGHIJ', title: 'bad code' }, { code, title: 7 }, null, 'text', [],
      { code: 'klmnopqrst', title: 'T'.repeat(500), updatedAt: 'yesterday' },
    ],
  }, 'disco_dana');
  assert.deepEqual(read, { author: 'Disco_Dana', songs: [{ code, title: 'Night Drive', updatedAt: 1_700_000_000_000 }, { code: 'klmnopqrst', title: 'T'.repeat(60), updatedAt: 0 }] });
  assert.equal(readUserSongs({ author: '<img src=x>', songs: [] }, 'dana').author, 'dana', 'a name other than the one asked for is not shown');
  assert.equal(readUserSongs({ songs: Array.from({ length: 500 }, () => ({ code, title: 'x', updatedAt: 1 })) }, 'dana').songs.length, 50);
  for (const junk of [null, undefined, 'text', 4, [], { songs: 'many' }, { songs: {} }]) assert.deepEqual(readUserSongs(junk, 'dana'), { author: 'dana', songs: [] });
});

test('reading a person\'s songs sends no session, and tells a missing route from a server that is down', async () => {
  const env: Env = { DB: createLocalDatabase(), ALLOWED_ORIGINS: '', OWNER_INVITE: 'owner-secret' };
  const direct = async (method: string, path: string, body?: unknown, token?: string) => (await handle(new Request(`https://api.example${path}`, {
    method, headers: token ? { Authorization: `Bearer ${token}` } : {}, body: body === undefined ? undefined : JSON.stringify(body),
  }), env)).json() as Promise<Record<string, any>>;
  const token = (await direct('POST', '/signup', { username: 'Ian', password: PASSWORD, invite: 'owner-secret' })).token as string;
  const code = (await direct('POST', '/songs', { projectId: crypto.randomUUID(), title: 'Friday Night', project: { format: 'discobot-project', project: {} } }, token)).code as string;

  const realFetch = globalThis.fetch;
  const seen: Array<{ path: string; headers: Record<string, string> }> = [];
  let server: (request: Request) => Promise<Response> = request => handle(request, env);
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seen.push({ path: String(input), headers: { ...(init?.headers as Record<string, string>) } });
    return server(new Request(`https://api.example${String(input)}`, init));
  }) as typeof fetch;
  try {
    const list = await songsApi.by('ian');
    assert.deepEqual([list.author, list.songs.map(song => [song.code, song.title])], ['Ian', [[code, 'Friday Night']]]);
    assert.deepEqual(seen, [{ path: '/users/ian/songs', headers: {} }], 'one request, with no token');
    assert.deepEqual(await songsApi.by('Nobody_Here'), { author: 'Nobody_Here', songs: [] });

    // The site is published before the API is deployed: the old server has no such route.
    server = async () => new Response(JSON.stringify({ error: 'Not found.' }), { status: 404 });
    await assert.rejects(songsApi.by('ian'), (error: unknown) => error instanceof AccountError && error.status === 404);
    server = async () => { throw new TypeError('Failed to fetch'); };
    await assert.rejects(songsApi.by('ian'), (error: unknown) => error instanceof AccountError && error.status === 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a description from the server is text, trimmed and capped, and a server without them still works', async () => {
  const code = 'abcdefghij';
  const read = readUserSongs({ songs: [
    { code, title: 'A', updatedAt: 1, description: '  <b>Slow</b> one\u0007  ' },
    { code: 'klmnopqrst', title: 'B', updatedAt: 1, description: 'x'.repeat(900) },
    { code: 'uvwxyzabcd', title: 'C', updatedAt: 1, description: 42 },
    { code: 'efghijklmn', title: 'D', updatedAt: 1, description: '   ' },
  ] }, 'dana');
  assert.deepEqual(read.songs.map(song => song.description), ['<b>Slow</b> one', 'x'.repeat(280), undefined, undefined], 'kept as text; none for a value that is not text or is blank');
  assert.ok(!('description' in read.songs[2]), 'no empty key either');

  const env: Env = { DB: createLocalDatabase(), ALLOWED_ORIGINS: '', OWNER_INVITE: 'owner-secret' };
  const direct = async (method: string, path: string, body?: unknown, token?: string) => (await handle(new Request(`https://api.example${path}`, {
    method, headers: token ? { Authorization: `Bearer ${token}` } : {}, body: body === undefined ? undefined : JSON.stringify(body),
  }), env)).json() as Promise<Record<string, any>>;
  const token = (await direct('POST', '/signup', { username: 'Ian', password: PASSWORD, invite: 'owner-secret' })).token as string;
  const projectId = crypto.randomUUID();
  const made = (await direct('POST', '/songs', { projectId, title: 'Friday Night', description: 'For the weekend', project: { format: 'discobot-project', project: {} } }, token)).code as string;

  const realFetch = globalThis.fetch;
  let server: (request: Request) => Promise<Response> = request => handle(request, env);
  const sent: unknown[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push(init?.body ? JSON.parse(String(init.body)) : null);
    return server(new Request(`https://api.example${String(input)}`, init));
  }) as typeof fetch;
  try {
    assert.deepEqual((await songsApi.by('ian')).songs.map(song => song.description), ['For the weekend']);
    assert.equal((await songsApi.get(made)).description, 'For the weekend');
    await account.signIn('Ian', PASSWORD);
    const mine = await songsApi.mine();
    assert.deepEqual(mine.map(song => [song.code, song.description, song.listed]), [[made, 'For the weekend', true]]);
    await songsApi.settings(made, { listed: false });
    await songsApi.order([made]);
    assert.deepEqual(sent.slice(-2), [{ listed: false }, { codes: [made] }]);
    assert.deepEqual((await songsApi.by('ian')).songs, []);

    // The older server: no description, every song listed, and the new routes answer 404.
    server = async request => new URL(request.url).pathname === '/songs' && request.method === 'GET'
      ? new Response(JSON.stringify({ songs: [{ code: made, projectId, title: 'Friday Night', updatedAt: 5 }] }), { status: 200 })
      : new Response(JSON.stringify({ error: 'Not found.' }), { status: 404 });
    assert.deepEqual((await songsApi.mine()).map(song => [song.description, song.listed]), [['', true]]);
    await assert.rejects(songsApi.settings(made, { listed: false }), (error: unknown) => error instanceof AccountError && error.status === 404);
    await assert.rejects(songsApi.order([made]), (error: unknown) => error instanceof AccountError && error.status === 404);
  } finally {
    await account.signOut();
    globalThis.fetch = realFetch;
  }
});

// A person's page reads a song to play it without opening the projects (2026-12-17: Play said every song was damaged).
test('a song is read on a page that never opened the projects, once it is given the defaults', async () => {
  const { setup } = await import('./helpers/store.ts');
  const { LocalProjectService } = await import('../src/services/localService.ts');
  const { DEFAULT_DRUM_FX, DEFAULT_EFFECTS_LOOP, DEFAULT_PARAMS, createDefaultDrumState } = await import('../src/studio/studioState.ts');
  const file = setup().exportProject();
  const fresh = new LocalProjectService();
  fresh.setDefaults({ synthParams: DEFAULT_PARAMS, drumState: createDefaultDrumState(), effectsLoop: DEFAULT_EFFECTS_LOOP, drumFx: DEFAULT_DRUM_FX });
  const read = fresh.readProjectFile(file);
  assert.ok(read.ok, read.ok ? '' : read.error);
});
