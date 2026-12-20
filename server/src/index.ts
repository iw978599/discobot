import { checkPassword, checkUsername } from './rules.ts';
import { hashPassword, newInviteCode, newRecoveryCode, newSongCode, newToken, normalizeCode, sameText, sha256, verifyPassword } from './secrets.ts';

// The part of Cloudflare's D1 interface this API uses, so tests can stand in a local SQLite.
export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}
export interface Database {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown[]>;
}
export interface Env {
  DB: Database;
  // Comma-separated origins allowed to call the API from a browser.
  ALLOWED_ORIGINS: string;
  // A secret. Signing up with it as the invite code creates the owner, once.
  OWNER_INVITE?: string;
  // The rooms of live sessions (live.ts), one Durable Object for each shared project or rack. Absent where
  // the Worker was deployed without them, and then a live session is refused.
  LIVE?: { idFromName(name: string): unknown; get(id: unknown): { fetch(request: Request): Promise<Response> } };
}

interface UserRow { id: string; username: string; username_key: string; password_hash: string; recovery_hash: string; is_owner: number; created_at: number }

export const SESSION_DAYS = 90;
export const MAX_FAILURES = 8;
export const FAILURE_WINDOW_MS = 15 * 60_000;
export const MAX_OPEN_INVITES = 50;
export const MAX_PROJECTS = 100;
// In characters of JSON. A fifteen-minute song of 25 scenes is about 1,050,000 (asked for 2026-12-20).
export const MAX_PROJECT_BYTES = 1_500_000;
// The database holds at most 2,000,000 bytes in a row, and a character can be more than one.
export const MAX_ROW_BYTES = 1_900_000;
export const MAX_RACKS = 100;
export const MAX_RACK_BYTES = 400_000;
export const MAX_SONGS = 50;
export const MAX_SHARED_WITH = 8;
const MAX_BODY_BYTES = 4096;
const DAY_MS = 86_400_000;

class Refusal extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

const tooLong = (data: string, most: number) => data.length > most || new TextEncoder().encode(data).length > MAX_ROW_BYTES;

const json = (status: number, body: unknown, headers: HeadersInit = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
});

// An answer holding something stored as JSON, put in as the text it is: a large project is not worth reading
// and writing out again on a plan that counts the milliseconds.
const withStored = (answer: Record<string, unknown>, key: string, stored: string) => {
  const response = json(200, null);
  return new Response(`${JSON.stringify(answer).slice(0, -1)},${JSON.stringify(key)}:${stored}}`, { status: 200, headers: response.headers });
};

async function readBody(request: Request, limit = MAX_BODY_BYTES): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > limit) throw new Refusal(413, 'That request is too large.');
  if (!text) return {};
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch { /* handled below */ }
  throw new Refusal(400, 'That request could not be read.');
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');
// What /signin, /signup, /recover and /me answer with. Discobot Rack calls /signin, /signout and /me too
// (docs/RACK_API.md): their fields are a contract between the two apps.
const publicUser = (user: UserRow) => ({ username: user.username, owner: user.is_owner === 1, createdAt: user.created_at });

async function startSession(env: Env, userId: string, now: number) {
  const token = newToken();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').bind(await sha256(token), userId, now, now + SESSION_DAYS * DAY_MS),
  ]);
  return token;
}

async function sessionUser(env: Env, request: Request, now: number) {
  const header = request.headers.get('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new Refusal(401, 'Sign in first.');
  const tokenHash = await sha256(token);
  const user = await env.DB.prepare(
    'SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?',
  ).bind(tokenHash, now).first<UserRow>();
  if (!user) throw new Refusal(401, 'You have been signed out. Sign in again.');
  return { user, tokenHash };
}

async function requireOwner(env: Env, request: Request, now: number) {
  const session = await sessionUser(env, request, now);
  if (session.user.is_owner !== 1) throw new Refusal(403, 'Only the owner can do that.');
  return session;
}

async function tooManyFailures(env: Env, usernameKey: string, now: number) {
  const row = await env.DB.prepare('SELECT COUNT(*) AS failures FROM sign_in_failures WHERE username_key = ? AND at > ?').bind(usernameKey, now - FAILURE_WINDOW_MS).first<{ failures: number }>();
  return (row?.failures ?? 0) >= MAX_FAILURES;
}

async function recordFailure(env: Env, usernameKey: string, now: number) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sign_in_failures WHERE at <= ?').bind(now - FAILURE_WINDOW_MS),
    env.DB.prepare('INSERT INTO sign_in_failures (username_key, at) VALUES (?, ?)').bind(usernameKey, now),
  ]);
}

const LOCKED = 'Too many wrong attempts. Wait fifteen minutes and try again.';
// Checked when the username does not exist, so a wrong username takes as long as a wrong password.
let decoyHash: Promise<string> | null = null;

async function removeUser(env: Env, userId: string) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM projects WHERE owner_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM project_shares WHERE owner_id = ? OR member_id = ?').bind(userId, userId),
    env.DB.prepare('DELETE FROM racks WHERE owner_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM rack_shares WHERE owner_id = ? OR member_id = ?').bind(userId, userId),
    env.DB.prepare('DELETE FROM songs WHERE owner_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM invites WHERE created_by = ? AND used_by IS NULL').bind(userId),
    env.DB.prepare('UPDATE invites SET used_by = NULL WHERE used_by = ?').bind(userId),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId),
  ]);
}

async function signUp(env: Env, body: Record<string, unknown>, now: number) {
  const username = text(body.username).trim();
  const password = text(body.password);
  const invite = text(body.invite).trim();
  const problem = checkUsername(username) || checkPassword(password, username);
  if (problem) throw new Refusal(400, problem);
  if (!invite) throw new Refusal(400, 'Enter your invite code.');
  const usernameKey = username.toLowerCase();
  if (await env.DB.prepare('SELECT 1 AS taken FROM users WHERE username_key = ?').bind(usernameKey).first()) throw new Refusal(409, 'That username is taken.');

  const id = crypto.randomUUID();
  const inviteCode = normalizeCode(invite);
  const ownerInvite = env.OWNER_INVITE ? await sameText(invite, env.OWNER_INVITE) : false;
  let owner = false;
  if (ownerInvite && !(await env.DB.prepare('SELECT 1 AS present FROM users WHERE is_owner = 1').first())) {
    owner = true;
  } else {
    // Claiming is one statement, so two people cannot use the same code.
    const claim = await env.DB.prepare('UPDATE invites SET used_by = ?, used_at = ? WHERE code = ? AND used_at IS NULL').bind(id, now, inviteCode).run();
    if (claim.meta.changes !== 1) throw new Refusal(403, 'That invite code is not valid, or has already been used.');
  }

  const recoveryCode = newRecoveryCode();
  try {
    await env.DB.prepare(
      'INSERT INTO users (id, username, username_key, password_hash, recovery_hash, is_owner, invite_code, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(id, username, usernameKey, await hashPassword(password), await sha256(normalizeCode(recoveryCode)), owner ? 1 : 0, owner ? null : inviteCode, now).run();
  } catch {
    // Someone took the username between the check and the insert: give the invite back.
    if (!owner) await env.DB.prepare('UPDATE invites SET used_by = NULL, used_at = NULL WHERE code = ? AND used_by = ?').bind(inviteCode, id).run();
    throw new Refusal(409, 'That username is taken.');
  }
  return json(201, { token: await startSession(env, id, now), recoveryCode, user: { username, owner, createdAt: now } });
}

async function signIn(env: Env, body: Record<string, unknown>, now: number) {
  const usernameKey = text(body.username).trim().toLowerCase().slice(0, 40);
  const password = text(body.password).slice(0, 400);
  if (!usernameKey || !password) throw new Refusal(400, 'Enter your username and password.');
  if (await tooManyFailures(env, usernameKey, now)) throw new Refusal(429, LOCKED);
  const user = await env.DB.prepare('SELECT * FROM users WHERE username_key = ?').bind(usernameKey).first<UserRow>();
  decoyHash ??= hashPassword(newToken());
  const correct = await verifyPassword(password, user ? user.password_hash : await decoyHash);
  if (!user || !correct) {
    await recordFailure(env, usernameKey, now);
    throw new Refusal(401, 'That username or password is not right.');
  }
  return json(200, { token: await startSession(env, user.id, now), user: publicUser(user) });
}

async function recover(env: Env, body: Record<string, unknown>, now: number) {
  const usernameKey = text(body.username).trim().toLowerCase().slice(0, 40);
  const code = normalizeCode(text(body.recoveryCode).slice(0, 80));
  const password = text(body.newPassword);
  if (!usernameKey || !code) throw new Refusal(400, 'Enter your username and recovery code.');
  if (await tooManyFailures(env, usernameKey, now)) throw new Refusal(429, LOCKED);
  const user = await env.DB.prepare('SELECT * FROM users WHERE username_key = ?').bind(usernameKey).first<UserRow>();
  if (!user || !(await sameText(await sha256(code), user.recovery_hash))) {
    await recordFailure(env, usernameKey, now);
    throw new Refusal(401, 'That username or recovery code is not right.');
  }
  const problem = checkPassword(password, user.username);
  if (problem) throw new Refusal(400, problem);
  // A recovery code works once: using it issues a new one and signs out every browser.
  const recoveryCode = newRecoveryCode();
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET password_hash = ?, recovery_hash = ? WHERE id = ?').bind(await hashPassword(password), await sha256(normalizeCode(recoveryCode)), user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM sign_in_failures WHERE username_key = ?').bind(usernameKey),
  ]);
  return json(200, { token: await startSession(env, user.id, now), recoveryCode, user: publicUser(user) });
}

// Asks for the password again before anything that cannot be undone, so an unattended
// signed-in browser is not enough.
async function confirmPassword(env: Env, user: UserRow, password: string, now: number) {
  if (await tooManyFailures(env, user.username_key, now)) throw new Refusal(429, LOCKED);
  if (!password || !(await verifyPassword(password, user.password_hash))) {
    await recordFailure(env, user.username_key, now);
    throw new Refusal(403, 'That password is not right.');
  }
}

interface KeptRow { id: string; name: string; revision: number; updated_at: number; deleted: number; data: string; members?: number; updated_by?: string | null; owner?: string }
const KEPT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const revisionOf = (value: unknown) => (Number.isInteger(value) ? value as number : -1);

// What an account keeps: projects, and the racks of Discobot Rack (docs/RACK_API.md). Both follow the
// rules below, each in tables of its own, so neither can appear in an answer about the other. The
// names of tables and columns here go into SQL as they are, and come from nowhere but this list.
interface Kind {
  // What it is called in a message, in an answer, and in the list of them.
  word: 'project' | 'rack'; list: 'projects' | 'racks';
  table: string; shares: string; shareId: string;
  most: number; bytes: number;
  valid: (value: Record<string, unknown>) => boolean;
  invalid: string; tooLarge: string;
  // The room of its live session. A rack's is never a project's, even where their ids are the same.
  room: (ownerId: string, id: string) => string;
}
const PROJECT: Kind = {
  word: 'project', list: 'projects', table: 'projects', shares: 'project_shares', shareId: 'project_id',
  most: MAX_PROJECTS, bytes: MAX_PROJECT_BYTES,
  valid: project => project.format === 'discobot-project',
  invalid: 'That is not a Discobot project.', tooLarge: 'This project is too large to sync.',
  room: (ownerId, id) => `${ownerId}:${id}`,
};
const RACK: Kind = {
  word: 'rack', list: 'racks', table: 'racks', shares: 'rack_shares', shareId: 'rack_id',
  most: MAX_RACKS, bytes: MAX_RACK_BYTES,
  valid: rack => Number.isInteger(rack.version) && (rack.version as number) >= 1 && (rack.version as number) <= 1000 && Array.isArray(rack.modules) && Array.isArray(rack.cables),
  invalid: 'That is not a rack.', tooLarge: 'This rack is too large to sync.',
  room: (ownerId, id) => `rack:${ownerId}:${id}`,
};
const changedElsewhere = (kind: Kind) => `This ${kind.word} was changed somewhere else.`;
const notShared = (kind: Kind) => `That ${kind.word} is not shared with you.`;
// The username of whoever saved one last, for the two lists.
const savedBy = (kind: Kind) => `(SELECT username FROM users WHERE users.id = ${kind.table}.updated_by) AS updated_by`;

// One being saved: its name, the revision the save is based on, and the contents as text.
async function savedContents(request: Request, kind: Kind) {
  const body = await readBody(request, kind.bytes + 2048);
  const contents = body[kind.word];
  const name = text(body.name).trim().slice(0, 60);
  if (!name || !contents || typeof contents !== 'object' || Array.isArray(contents) || !kind.valid(contents as Record<string, unknown>)) throw new Refusal(400, kind.invalid);
  const data = JSON.stringify(contents);
  if (tooLong(data, kind.bytes)) throw new Refusal(413, kind.tooLarge);
  return { name, data, base: revisionOf(body.baseRevision) };
}

// Both are stored as the browser sent them. The browser sanitizes whatever it downloads,
// exactly as it does for a file, so the server only checks size and shape.
async function kept(kind: Kind, request: Request, env: Env, now: number, rest: string): Promise<Response> {
  const { table, shares, shareId, word } = kind;
  const { user } = await sessionUser(env, request, now);
  const method = request.method;
  if (rest === '' && method === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT id, name, revision, updated_at, deleted, ${savedBy(kind)},
        (SELECT COUNT(*) FROM ${shares} WHERE ${shares}.owner_id = ${table}.owner_id AND ${shares}.${shareId} = ${table}.id) AS members
       FROM ${table} WHERE owner_id = ? ORDER BY updated_at DESC`,
    ).bind(user.id).all<KeptRow>();
    return json(200, { [kind.list]: results.map(row => ({
      id: row.id, name: row.name, revision: row.revision, updatedAt: row.updated_at, deleted: row.deleted === 1,
      // Only there for a project that is shared, so most answers are as they always were.
      ...(row.members ? { sharedWith: row.members, savedBy: row.updated_by ?? user.username } : {}),
    })) });
  }

  const [, id, action] = /^\/([^/]+)(\/delete|\/sharing|\/share|\/unshare)?$/.exec(rest) || [];
  if (!id || !KEPT_ID.test(id)) throw new Refusal(404, 'Not found.');
  const row = await env.DB.prepare(`SELECT id, name, revision, updated_at, deleted, data FROM ${table} WHERE owner_id = ? AND id = ?`).bind(user.id, id).first<KeptRow>();

  // Sharing is the owner's alone: who else may open and save this project.
  if (action === '/sharing' || action === '/share' || action === '/unshare') {
    if (!row || row.deleted === 1) throw new Refusal(404, `That ${word} is not in your account yet.`);
    if (method === 'GET' && action === '/sharing') {
      const { results } = await env.DB.prepare(
        `SELECT users.username FROM ${shares} JOIN users ON users.id = ${shares}.member_id WHERE ${shares}.owner_id = ? AND ${shares}.${shareId} = ? ORDER BY ${shares}.created_at, users.username`,
      ).bind(user.id, id).all<{ username: string }>();
      return json(200, { members: results.map(member => member.username) });
    }
    if (method !== 'POST' || action === '/sharing') throw new Refusal(404, 'Not found.');
    const usernameKey = text((await readBody(request)).username).trim().toLowerCase().slice(0, 40);
    const member = usernameKey ? await env.DB.prepare('SELECT id FROM users WHERE username_key = ?').bind(usernameKey).first<{ id: string }>() : null;
    if (!member) throw new Refusal(404, 'No account has that username.');
    if (action === '/unshare') {
      await env.DB.prepare(`DELETE FROM ${shares} WHERE owner_id = ? AND ${shareId} = ? AND member_id = ?`).bind(user.id, id, member.id).run();
      return json(200, { ok: true });
    }
    if (member.id === user.id) throw new Refusal(400, 'That is your own account.');
    const count = await env.DB.prepare(`SELECT COUNT(*) AS members FROM ${shares} WHERE owner_id = ? AND ${shareId} = ? AND member_id != ?`).bind(user.id, id, member.id).first<{ members: number }>();
    if ((count?.members ?? 0) >= MAX_SHARED_WITH) throw new Refusal(409, `A ${word} can be shared with up to ${MAX_SHARED_WITH} people.`);
    await env.DB.prepare(`INSERT OR IGNORE INTO ${shares} (owner_id, ${shareId}, member_id, created_at) VALUES (?, ?, ?, ?)`).bind(user.id, id, member.id, now).run();
    return json(200, { ok: true });
  }

  if (method === 'GET' && !action) {
    if (!row || row.deleted === 1) throw new Refusal(404, `That ${word} is not in your account.`);
    return withStored({ id: row.id, name: row.name, revision: row.revision, updatedAt: row.updated_at }, word, row.data);
  }

  if (method === 'POST' && action) {
    const base = revisionOf((await readBody(request)).baseRevision);
    if (!row || row.deleted === 1) return json(200, { ok: true });
    const removed = await env.DB.prepare(`UPDATE ${table} SET deleted = 1, data = '', revision = revision + 1, updated_at = ? WHERE owner_id = ? AND id = ? AND revision = ?`).bind(now, user.id, id, base).run();
    if (removed.meta.changes !== 1) return json(409, { error: changedElsewhere(kind), revision: row.revision });
    // A deleted project is shared with nobody. The people it was shared with keep their own copies.
    await env.DB.prepare(`DELETE FROM ${shares} WHERE owner_id = ? AND ${shareId} = ?`).bind(user.id, id).run();
    return json(200, { ok: true });
  }

  if (method === 'PUT' && !action) {
    const { name, data, base } = await savedContents(request, kind);
    if (!row) {
      if (base !== 0) return json(409, { error: changedElsewhere(kind), revision: 0 });
      const count = await env.DB.prepare(`SELECT COUNT(*) AS live FROM ${table} WHERE owner_id = ? AND deleted = 0`).bind(user.id).first<{ live: number }>();
      if ((count?.live ?? 0) >= kind.most) throw new Refusal(507, `An account holds up to ${kind.most} ${kind.list}. Delete some to sync more.`);
      try {
        await env.DB.prepare(`INSERT INTO ${table} (owner_id, id, name, revision, updated_at, deleted, data, updated_by) VALUES (?, ?, ?, 1, ?, 0, ?, ?)`).bind(user.id, id, name, now, data, user.id).run();
      } catch {
        return json(409, { error: changedElsewhere(kind), revision: 1 });
      }
      return json(201, { revision: 1 });
    }
    // One statement checks the revision and writes, so two browsers cannot both win.
    const saved = await env.DB.prepare(`UPDATE ${table} SET name = ?, data = ?, deleted = 0, revision = revision + 1, updated_at = ?, updated_by = ? WHERE owner_id = ? AND id = ? AND revision = ?`).bind(name, data, now, user.id, user.id, id, base).run();
    if (saved.meta.changes !== 1) return json(409, { error: changedElsewhere(kind), revision: row.revision });
    return json(200, { revision: row.revision + 1 });
  }

  throw new Refusal(404, 'Not found.');
}

// What other people have shared with this account. A member reads and saves the owner's
// copy under the same rule as the owner: a save names the revision it was based on and is
// refused if the project has moved on. A member cannot delete it or share it further.
async function shared(kind: Kind, request: Request, env: Env, now: number, rest: string): Promise<Response> {
  const { table, shares, shareId, word } = kind;
  const { user } = await sessionUser(env, request, now);
  const method = request.method;
  if (rest === '' && method === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT ${table}.id, ${table}.name, ${table}.revision, ${table}.updated_at, owners.username AS owner, ${savedBy(kind)}
       FROM ${shares} JOIN ${table} ON ${table}.owner_id = ${shares}.owner_id AND ${table}.id = ${shares}.${shareId}
       JOIN users AS owners ON owners.id = ${shares}.owner_id
       WHERE ${shares}.member_id = ? AND ${table}.deleted = 0 ORDER BY ${table}.updated_at DESC`,
    ).bind(user.id).all<KeptRow>();
    return json(200, { [kind.list]: results.map(row => ({ owner: row.owner, id: row.id, name: row.name, revision: row.revision, updatedAt: row.updated_at, savedBy: row.updated_by ?? row.owner })) });
  }

  const [, ownerName, id, action] = /^\/([^/]+)\/([^/]+)(\/leave)?$/.exec(rest) || [];
  if (!ownerName || !id || !KEPT_ID.test(id)) throw new Refusal(404, 'Not found.');
  const row = await env.DB.prepare(
    `SELECT ${table}.owner_id AS owner, ${table}.id, ${table}.name, ${table}.revision, ${table}.updated_at, ${table}.deleted, ${table}.data
     FROM ${shares} JOIN ${table} ON ${table}.owner_id = ${shares}.owner_id AND ${table}.id = ${shares}.${shareId}
     JOIN users AS owners ON owners.id = ${shares}.owner_id
     WHERE ${shares}.member_id = ? AND owners.username_key = ? AND ${table}.id = ? AND ${table}.deleted = 0`,
  ).bind(user.id, ownerName.toLowerCase().slice(0, 40), id).first<KeptRow>();
  if (!row) throw new Refusal(404, notShared(kind));

  if (method === 'GET' && !action) return withStored({ id: row.id, name: row.name, revision: row.revision, updatedAt: row.updated_at }, word, row.data);

  if (method === 'POST' && action) {
    await env.DB.prepare(`DELETE FROM ${shares} WHERE owner_id = ? AND ${shareId} = ? AND member_id = ?`).bind(row.owner, id, user.id).run();
    return json(200, { ok: true });
  }

  if (method === 'PUT' && !action) {
    const { name, data, base } = await savedContents(request, kind);
    const saved = await env.DB.prepare(`UPDATE ${table} SET name = ?, data = ?, revision = revision + 1, updated_at = ?, updated_by = ? WHERE owner_id = ? AND id = ? AND revision = ? AND deleted = 0`).bind(name, data, now, user.id, row.owner, id, base).run();
    if (saved.meta.changes !== 1) return json(409, { error: changedElsewhere(kind), revision: row.revision });
    return json(200, { revision: row.revision + 1 });
  }

  throw new Refusal(404, 'Not found.');
}

interface SongRow { code: string; owner_id: string; project_id: string; title: string; updated_at: number; data: string; description: string | null; listed: number }
const SONG_CODE = /^[a-z0-9]{10}$/;
export const MAX_DESCRIPTION = 280;
// The publisher's own words about a song: plain text, trimmed, no control characters, at most MAX_DESCRIPTION.
const describe = (value: unknown) => text(value).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, MAX_DESCRIPTION);
// The order of a person's songs: those they have placed, in their order, then the rest, newest first.
const SONG_ORDER = 'songs.position IS NULL, songs.position, songs.updated_at DESC, songs.code';

// Published songs. Reading one needs no account: the code is the key. Everything else is the publisher's.
async function songs(request: Request, env: Env, now: number, rest: string): Promise<Response> {
  const method = request.method;
  const [, code, action] = /^\/([^/]+)(\/delete|\/settings)?$/.exec(rest) || [];

  if (method === 'GET' && code && !action) {
    if (!SONG_CODE.test(code)) throw new Refusal(404, 'That song was not found. It may have been unpublished.');
    const song = await env.DB.prepare('SELECT songs.title, songs.updated_at, songs.data, songs.description, users.username FROM songs JOIN users ON users.id = songs.owner_id WHERE songs.code = ?').bind(code).first<{ title: string; updated_at: number; data: string; description: string | null; username: string }>();
    if (!song) throw new Refusal(404, 'That song was not found. It may have been unpublished.');
    return withStored({ title: song.title, author: song.username, updatedAt: song.updated_at, ...(song.description ? { description: song.description } : {}) }, 'project', song.data);
  }

  const { user } = await sessionUser(env, request, now);

  if (method === 'GET' && rest === '') {
    const { results } = await env.DB.prepare(`SELECT code, project_id, title, updated_at, description, listed FROM songs WHERE owner_id = ? ORDER BY ${SONG_ORDER}`).bind(user.id).all<SongRow>();
    return json(200, { songs: results.map(row => ({ code: row.code, projectId: row.project_id, title: row.title, updatedAt: row.updated_at, description: row.description ?? '', listed: row.listed !== 0 })) });
  }

  // The order of this person's page: every code named, once, and all of them theirs.
  if (method === 'POST' && rest === '/order') {
    const body = await readBody(request);
    const codes = body.codes as unknown[];
    if (!Array.isArray(codes) || codes.length > MAX_SONGS || codes.some(entry => typeof entry !== 'string' || !SONG_CODE.test(entry)) || new Set(codes).size !== codes.length) throw new Refusal(400, 'That is not a list of song codes.');
    const mine = await env.DB.prepare('SELECT code FROM songs WHERE owner_id = ?').bind(user.id).all<{ code: string }>();
    const own = new Set(mine.results.map(row => row.code));
    if ((codes as string[]).some(entry => !own.has(entry))) throw new Refusal(404, 'That song was not found.');
    await env.DB.batch([
      env.DB.prepare('UPDATE songs SET position = NULL WHERE owner_id = ?').bind(user.id),
      ...(codes as string[]).map((entry, place) => env.DB.prepare('UPDATE songs SET position = ? WHERE code = ? AND owner_id = ?').bind(place, entry, user.id)),
    ]);
    return json(200, { ok: true });
  }

  // The description and whether the song is on its publisher's page: the publisher's alone.
  if (method === 'POST' && code && action === '/settings') {
    const body = await readBody(request);
    const sets: string[] = [], values: unknown[] = [];
    if ('description' in body) {
      if (typeof body.description !== 'string') throw new Refusal(400, 'A description is text.');
      sets.push('description = ?'); values.push(describe(body.description) || null);
    }
    if ('listed' in body) {
      if (typeof body.listed !== 'boolean') throw new Refusal(400, 'Listed is true or false.');
      sets.push('listed = ?'); values.push(body.listed ? 1 : 0);
    }
    if (!sets.length) throw new Refusal(400, 'Nothing to change.');
    const changed = await env.DB.prepare(`UPDATE songs SET ${sets.join(', ')} WHERE code = ? AND owner_id = ?`).bind(...values, code, user.id).run();
    if (changed.meta.changes !== 1) throw new Refusal(404, 'That song was not found.');
    return json(200, { ok: true });
  }

  if (method === 'POST' && rest === '') {
    const body = await readBody(request, MAX_PROJECT_BYTES + 2048);
    const project = body.project, projectId = text(body.projectId), title = text(body.title).trim().slice(0, 60);
    if (!title || !KEPT_ID.test(projectId) || !project || typeof project !== 'object' || Array.isArray(project) || (project as { format?: unknown }).format !== 'discobot-project') throw new Refusal(400, 'That is not a Discobot project.');
    const data = JSON.stringify(project);
    if (tooLong(data, MAX_PROJECT_BYTES)) throw new Refusal(413, 'This project is too large to publish.');
    // Without a description in the request the song keeps the one it has.
    const hasDescription = 'description' in body;
    if (hasDescription && typeof body.description !== 'string') throw new Refusal(400, 'A description is text.');
    const description = describe(body.description) || null;
    const existing = await env.DB.prepare('SELECT code FROM songs WHERE owner_id = ? AND project_id = ?').bind(user.id, projectId).first<{ code: string }>();
    if (existing) {
      if (hasDescription) await env.DB.prepare('UPDATE songs SET title = ?, data = ?, updated_at = ?, description = ? WHERE code = ?').bind(title, data, now, description, existing.code).run();
      else await env.DB.prepare('UPDATE songs SET title = ?, data = ?, updated_at = ? WHERE code = ?').bind(title, data, now, existing.code).run();
      return json(200, { code: existing.code });
    }
    const count = await env.DB.prepare('SELECT COUNT(*) AS published FROM songs WHERE owner_id = ?').bind(user.id).first<{ published: number }>();
    if ((count?.published ?? 0) >= MAX_SONGS) throw new Refusal(507, `An account can publish up to ${MAX_SONGS} songs. Unpublish one first.`);
    const fresh = newSongCode();
    await env.DB.prepare('INSERT INTO songs (code, owner_id, project_id, title, created_at, updated_at, data, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(fresh, user.id, projectId, title, now, now, data, description).run();
    return json(201, { code: fresh });
  }

  if (method === 'POST' && code && action === '/delete') {
    // The site owner can take down any song; everyone else only their own.
    const removed = user.is_owner === 1
      ? await env.DB.prepare('DELETE FROM songs WHERE code = ?').bind(code).run()
      : await env.DB.prepare('DELETE FROM songs WHERE code = ? AND owner_id = ?').bind(code, user.id).run();
    if (removed.meta.changes !== 1) throw new Refusal(404, 'That song was not found.');
    return json(200, { ok: true });
  }

  throw new Refusal(404, 'Not found.');
}

const USERNAME = /^[A-Za-z0-9][A-Za-z0-9_-]{2,19}$/;

// One person's published songs, for the page that lists them. It needs no account and says
// nothing else about the account: a username nobody has and one with nothing published get
// the same answer, so this cannot be used to find out which usernames exist.
async function userSongs(env: Env, name: string): Promise<Response> {
  if (!USERNAME.test(name)) return json(200, { songs: [] });
  const { results } = await env.DB.prepare(
    `SELECT songs.code, songs.title, songs.updated_at, songs.description, users.username FROM users JOIN songs ON songs.owner_id = users.id WHERE users.username_key = ? AND songs.listed = 1 ORDER BY ${SONG_ORDER} LIMIT ?`,
  ).bind(name.toLowerCase(), MAX_SONGS).all<{ code: string; title: string; updated_at: number; description: string | null; username: string }>();
  return json(200, {
    ...(results.length ? { author: results[0].username } : {}),
    songs: results.map(row => ({ code: row.code, title: row.title, updatedAt: row.updated_at, ...(row.description ? { description: row.description } : {}) })),
  });
}

// Who may join the live session of a project or a rack, and which room it is: its owner, and the people it is
// shared with. A browser cannot put a header on a live connection, so the session token comes as the
// connection's second protocol name ("discobot", then the token), and never in the address.
export async function liveTarget(request: Request, env: Env, now: number): Promise<{ user: string; room: string }> {
  const [, racks, ownerName, id] = /^\/live(-racks)?\/([^/]+)\/([^/]+)$/.exec(new URL(request.url).pathname) || [];
  const kind = racks ? RACK : PROJECT, { table, shares, shareId } = kind;
  if (!ownerName || !id || !KEPT_ID.test(id)) throw new Refusal(404, 'Not found.');
  if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') throw new Refusal(426, 'A live session needs a live connection.');
  const [protocol, token] = (request.headers.get('Sec-WebSocket-Protocol') || '').split(',').map(part => part.trim());
  if (protocol !== 'discobot' || !token) throw new Refusal(401, 'Sign in first.');
  const user = await env.DB.prepare(
    'SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?',
  ).bind(await sha256(token), now).first<UserRow>();
  if (!user) throw new Refusal(401, 'You have been signed out. Sign in again.');
  const owner = await env.DB.prepare('SELECT id FROM users WHERE username_key = ?').bind(ownerName.toLowerCase().slice(0, 40)).first<{ id: string }>();
  if (!owner) throw new Refusal(404, notShared(kind));
  const allowed = owner.id === user.id
    ? await env.DB.prepare(`SELECT id FROM ${table} WHERE owner_id = ? AND id = ? AND deleted = 0`).bind(owner.id, id).first()
    : await env.DB.prepare(`SELECT ${shares}.${shareId} FROM ${shares} JOIN ${table} ON ${table}.owner_id = ${shares}.owner_id AND ${table}.id = ${shares}.${shareId} WHERE ${shares}.owner_id = ? AND ${shares}.${shareId} = ? AND ${shares}.member_id = ? AND ${table}.deleted = 0`).bind(owner.id, id, user.id).first();
  if (!allowed) throw new Refusal(404, notShared(kind));
  return { user: user.username, room: kind.room(owner.id, id) };
}

async function live(request: Request, env: Env, now: number): Promise<Response> {
  const { user, room } = await liveTarget(request, env, now);
  if (!env.LIVE) throw new Refusal(503, 'Live sessions are not available on this server yet.');
  // The room is told who it is; the token goes no further.
  const headers = new Headers(request.headers);
  headers.delete('Sec-WebSocket-Protocol');
  headers.delete('Authorization');
  headers.set('X-Live-User', user);
  return env.LIVE.get(env.LIVE.idFromName(room)).fetch(new Request(request.url, { method: 'GET', headers }));
}

async function route(request: Request, env: Env, now: number): Promise<Response> {
  const { pathname } = new URL(request.url);
  const method = request.method;
  const is = (verb: string, path: string) => method === verb && pathname === path;

  if (is('GET', '/')) return json(200, { service: 'discobot-api' });
  if (is('POST', '/signup')) return signUp(env, await readBody(request), now);
  if (is('POST', '/signin')) return signIn(env, await readBody(request), now);
  if (is('POST', '/recover')) return recover(env, await readBody(request), now);

  const songsOf = method === 'GET' ? /^\/users\/([^/]+)\/songs$/.exec(pathname) : null;
  if (songsOf) return userSongs(env, songsOf[1]);
  if (pathname === '/songs' || pathname.startsWith('/songs/')) return songs(request, env, now, pathname.slice('/songs'.length));
  if (pathname === '/projects' || pathname.startsWith('/projects/')) return kept(PROJECT, request, env, now, pathname.slice('/projects'.length));
  if (pathname === '/shared' || pathname.startsWith('/shared/')) return shared(PROJECT, request, env, now, pathname.slice('/shared'.length));
  if (pathname === '/racks' || pathname.startsWith('/racks/')) return kept(RACK, request, env, now, pathname.slice('/racks'.length));
  if (pathname === '/shared-racks' || pathname.startsWith('/shared-racks/')) return shared(RACK, request, env, now, pathname.slice('/shared-racks'.length));
  if (method === 'GET' && (pathname.startsWith('/live/') || pathname.startsWith('/live-racks/'))) return live(request, env, now);

  if (is('GET', '/me')) return json(200, { user: publicUser((await sessionUser(env, request, now)).user) });

  if (is('POST', '/signout')) {
    const { tokenHash } = await sessionUser(env, request, now);
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return json(200, { ok: true });
  }

  if (is('POST', '/signout-everywhere')) {
    const { user } = await sessionUser(env, request, now);
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
    return json(200, { ok: true });
  }

  if (is('POST', '/password')) {
    const { user, tokenHash } = await sessionUser(env, request, now);
    const body = await readBody(request);
    await confirmPassword(env, user, text(body.currentPassword).slice(0, 400), now);
    const problem = checkPassword(body.newPassword, user.username);
    if (problem) throw new Refusal(400, problem);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(text(body.newPassword)), user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user.id, tokenHash),
    ]);
    return json(200, { ok: true });
  }

  if (is('POST', '/recovery-code')) {
    const { user } = await sessionUser(env, request, now);
    await confirmPassword(env, user, text((await readBody(request)).password).slice(0, 400), now);
    const recoveryCode = newRecoveryCode();
    await env.DB.prepare('UPDATE users SET recovery_hash = ? WHERE id = ?').bind(await sha256(normalizeCode(recoveryCode)), user.id).run();
    return json(200, { recoveryCode });
  }

  if (is('POST', '/account/delete')) {
    const { user } = await sessionUser(env, request, now);
    await confirmPassword(env, user, text((await readBody(request)).password).slice(0, 400), now);
    await removeUser(env, user.id);
    return json(200, { ok: true });
  }

  if (is('GET', '/invites')) {
    const { user } = await requireOwner(env, request, now);
    const { results } = await env.DB.prepare(
      'SELECT invites.code, invites.created_at, invites.used_at, users.username AS used_by FROM invites LEFT JOIN users ON users.id = invites.used_by WHERE invites.created_by = ? ORDER BY invites.created_at DESC, invites.code',
    ).bind(user.id).all<{ code: string; created_at: number; used_at: number | null; used_by: string | null }>();
    return json(200, { invites: results.map(row => ({ code: row.code.replace(/(.{5})(?=.)/g, '$1-'), createdAt: row.created_at, usedAt: row.used_at, usedBy: row.used_by })) });
  }

  if (is('POST', '/invites')) {
    const { user } = await requireOwner(env, request, now);
    const open = await env.DB.prepare('SELECT COUNT(*) AS open FROM invites WHERE used_at IS NULL').first<{ open: number }>();
    if ((open?.open ?? 0) >= MAX_OPEN_INVITES) throw new Refusal(409, `There are already ${MAX_OPEN_INVITES} unused invite codes. Delete some first.`);
    const code = newInviteCode();
    await env.DB.prepare('INSERT INTO invites (code, created_by, created_at) VALUES (?, ?, ?)').bind(normalizeCode(code), user.id, now).run();
    return json(201, { code });
  }

  if (is('POST', '/invites/delete')) {
    await requireOwner(env, request, now);
    const code = normalizeCode(text((await readBody(request)).code).slice(0, 80));
    const removed = await env.DB.prepare('DELETE FROM invites WHERE code = ? AND used_at IS NULL').bind(code).run();
    if (removed.meta.changes !== 1) throw new Refusal(404, 'That invite code was not found, or has been used.');
    return json(200, { ok: true });
  }

  if (is('GET', '/members')) {
    await requireOwner(env, request, now);
    const { results } = await env.DB.prepare('SELECT username, is_owner, created_at FROM users ORDER BY created_at, username').all<{ username: string; is_owner: number; created_at: number }>();
    return json(200, { members: results.map(row => ({ username: row.username, owner: row.is_owner === 1, createdAt: row.created_at })) });
  }

  if (is('POST', '/members/remove')) {
    await requireOwner(env, request, now);
    const usernameKey = text((await readBody(request)).username).trim().toLowerCase().slice(0, 40);
    const target = await env.DB.prepare('SELECT * FROM users WHERE username_key = ?').bind(usernameKey).first<UserRow>();
    if (!target) throw new Refusal(404, 'That account was not found.');
    if (target.is_owner === 1) throw new Refusal(400, 'The owner account is removed from its own Delete Account button.');
    await removeUser(env, target.id);
    return json(200, { ok: true });
  }

  throw new Refusal(404, 'Not found.');
}

export async function handle(request: Request, env: Env, now = Date.now()): Promise<Response> {
  const origin = request.headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(entry => entry.trim()).filter(Boolean);
  const cors: Record<string, string> = origin && allowed.includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
    : { Vary: 'Origin' };
  const withCors = (response: Response) => {
    for (const [name, value] of Object.entries(cors)) response.headers.set(name, value);
    return response;
  };
  try {
    // A browser always sends Origin on these; a page on any other site is turned away.
    if (origin && !allowed.includes(origin)) throw new Refusal(403, 'This site is not allowed to use the Discobot API.');
    if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }));
    const response = await route(request, env, now);
    // A live connection is answered by its room, with headers that are not this function's to change.
    return response.status === 101 ? response : withCors(response);
  } catch (error) {
    if (error instanceof Refusal) return withCors(json(error.status, { error: error.message }));
    console.error('Unhandled error', error instanceof Error ? error.message : 'unknown');
    return withCors(json(500, { error: 'Something went wrong on the server. Try again.' }));
  }
}

export { LiveRoomObject } from './live.ts';
export default { fetch: (request: Request, env: Env) => handle(request, env) };
