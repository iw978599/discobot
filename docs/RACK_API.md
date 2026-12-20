# Discobot Rack and Discobot's accounts

Discobot Rack (https://github.com/iw978599/discobot-rack, published at
`https://iw978599.github.io/discobot-rack/`) lets people sign in with their Discobot account, keep racks in
it, share them and work on one together. This is what it may rely on from Discobot's server (`server/`).
**It is a contract: the rack is built to these names and fields, so none changes without changing both.**

The server's tests for it are `server/test/racks.test.ts`.

## The session both apps share

Both apps are at `https://iw978599.github.io`, so they share `localStorage`. The session is under the key
`discobot_session_v1`, as JSON:

```json
{ "token": "…", "user": { "username": "name", "owner": false, "createdAt": 1700000000000 } }
```

- Signing in writes it and signing out removes it, whichever app does it, so it counts for both.
- Each app listens for the window's `storage` event on that key (and on a null key, which is the whole of
  storage being cleared) and takes up what is there now, without writing it back.
- A 401 means the session that was sent is over. Remove the stored one only if it is still that one: the
  other app may have signed in again while the request was on its way.
- Anything that sends one person's work in several requests must stop if the person changes part way.

## Calling the server

- Published: the address the studio is built with (`VITE_API_URL`). Locally: `npm run dev:api`, at
  `http://127.0.0.1:8787`, in memory, with the owner invite `local-owner-invite`. It lets in the rack's own
  local addresses (ports 3100 and 4273); set `ALLOWED_ORIGINS` for any other, and `PORT` for another port.
  `POST /__reset` empties the local one.
- Bodies and answers are JSON. Signed-in requests carry `Authorization: Bearer <token>`. No cookies.
- A refusal is `{ error }`, a sentence that can be shown to the person.
- A server from before racks answers 404 to every route under "Racks". Read that as "not available yet",
  never as every rack having been deleted or unshared.

## Signing in

| Route | Body | Answer |
|---|---|---|
| `POST /signin` | `{ username, password }` | `{ token, user: { username, owner, createdAt } }` |
| `GET /me` | | `{ user: { username, owner, createdAt } }` |
| `POST /signout` | `{}` | `{ ok: true }` |

- `/signin` answers 400 with either field empty, 401 for a wrong username or password, and 429 after eight
  wrong attempts in fifteen minutes.
- `/me` and `/signout` answer 401 when the session is over. A session lasts 90 days.
- Making an account, recovering one and changing a password are done in the studio.

## Racks

| Route | Body | Answer |
|---|---|---|
| `GET /racks` | | `{ racks: [{ id, name, revision, updatedAt, deleted, sharedWith?, savedBy? }] }`, newest first |
| `GET /racks/<id>` | | `{ id, name, revision, updatedAt, rack }` |
| `PUT /racks/<id>` | `{ name, baseRevision, rack }` | `{ revision }`, 201 when new |
| `POST /racks/<id>/delete` | `{ baseRevision }` | `{ ok: true }` |
| `GET /racks/<id>/sharing` | | `{ members: [username] }` |
| `POST /racks/<id>/share`, `/unshare` | `{ username }` | `{ ok: true }` |
| `GET /shared-racks` | | `{ racks: [{ owner, id, name, revision, updatedAt, savedBy }] }` |
| `GET /shared-racks/<owner>/<id>` | | `{ id, name, revision, updatedAt, rack }` |
| `PUT /shared-racks/<owner>/<id>` | `{ name, baseRevision, rack }` | `{ revision }` |
| `POST /shared-racks/<owner>/<id>/leave` | `{}` | `{ ok: true }` |
| `GET /live-racks/<owner>/<id>` | a WebSocket | the rack's room |

- **Ids** are made by the browser: a UUID in small letters (`crypto.randomUUID()`). `<owner>` is a username, in
  any capitals.
- **Saving** names the revision the save is based on, 0 for a first save. One that has been overtaken gets
  409 with `{ error, revision }`, where `revision` is the account's. Nothing is merged and nothing is
  overwritten. Deleting follows the same rule.
- **A deleted rack** stays in `GET /racks` with `deleted: true` and no contents, so other browsers learn of it.
  Deleting it again is answered `{ ok: true }`, and saving on top of the marker's revision brings it back,
  shared with nobody.
- **`rack`** must be an object with a whole number `version` from 1 to 1000 and arrays `modules` and
  `cables`; anything else, or an empty name, is 400 "That is not a rack." Nothing further in is looked at, so
  whatever is downloaded must be checked by the browser, as a file would be. A name is cut to 60 characters.
- **Limits:** 100 racks an account (507 past it; deleted ones are not counted), 400,000 characters of JSON
  each (413), shared with eight people (409). They are counted apart from projects.
- **Sharing** is the owner's alone, as deleting is. `sharedWith` (how many people) and `savedBy` are in
  `GET /racks` only for a rack that is shared.
- **Someone without access** gets the same 404 whether or not there is such a rack.
- **Deleting an account** deletes its racks, their shares, and its place in other people's.

Racks and projects are in separate tables and never appear in each other's answers, even with the same id.

## A rack's room

`new WebSocket(address, ['discobot', token])`: the token is the second protocol name and never goes in the
address. It is open to the rack's owner and the people it is shared with. Refusals are 401 (no session), 404
(not shared, or deleted) and 503 (a server without rooms); a browser only sees the connection close.

The rules are those of a project's session, in `server/src/live.ts`, whose opening comment lists the
messages: `op`, `replace`, `state`, `presence` and `transport` are passed on, and `welcome`, `join`, `leave`
and `send-state` are the room's own. A message is at most 1,700,000 characters. `?was=<member id>` in the
address, from a browser coming back, closes its earlier connection. The room keeps nothing. A rack's room is
never a project's.
