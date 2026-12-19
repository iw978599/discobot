import type { DrumRow } from '../types';
import { noteNameToMidi } from '../utils/midiExport';
import { INPUT_LEAD_EXTRA_MS, MAX_INPUT_LEAD_MS, guestInputs, leadAfterLate, type GuestInputs } from './guestInput';

// A lane's notes played by a guest instrument (the `notes` feature of the guest protocol,
// docs/GUEST_PROTOCOL.md): the counterpart of `input`, which hands a guest a voice's sound. A guest
// holds each source in one of two modes. 'play': the lane's notes go to the guest in place of
// Discobot's own voice, and the sound it sends back with that `source` comes in through the lane.
// 'listen': a copy of its notes, the lane or drum sounding as it did. This says who holds what and
// sends the notes; it is outside React, like the playhead. Nothing here is stored in the project: a
// guest keeps its choice in its own settings and asks again.

export type NotesMode = 'play' | 'listen';
export interface NotesHold { id: string; mode: NotesMode }
export type GuestNoteEvent =
  | { kind: 'note'; id: number; note: number; velocity: number; wall: number; durationMs: number }
  | { kind: 'on'; id: number; note: number; velocity: number; wall: number }
  | { kind: 'off'; id: number; wall: number }
  | { kind: 'drum'; id: number; drum: DrumRow; velocity: number; wall: number };

interface Member {
  name: string;
  holds: NotesHold[];
  leadMs: number;
  send: (message: Record<string, unknown>) => void;
  // The live keys it has been told of and not yet that they were let go, by source and note.
  held: Map<string, number>;
  waiting: Map<string, GuestNoteEvent[]>;
}

const unit = (velocity: number) => Math.max(0, Math.min(1, Number.isFinite(velocity) ? velocity : 0));

export function createGuestNotes(inputs: GuestInputs) {
  const members = new Map<string, Member>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(listener => listener());
  let sequence = 0, queued = false;

  const playerOf = (source: string): { guestId: string; guestName: string } | undefined => {
    for (const [guestId, member] of members) if (member.holds.some(hold => hold.id === source && hold.mode === 'play')) return { guestId, guestName: member.name };
    return undefined;
  };
  const holds = (member: Member, source: string) => member.holds.some(hold => hold.id === source);
  const tell = (member: Member) => member.send({ type: 'notesSelected', sources: member.holds.map(hold => ({ ...hold })) });
  const flush = () => {
    queued = false;
    for (const member of members.values()) {
      for (const [source, events] of member.waiting) member.send({ type: 'notes', source, events });
      member.waiting.clear();
    }
  };
  // Events of one moment go in one message, so a chord arrives whole.
  const add = (member: Member, source: string, event: GuestNoteEvent) => {
    const events = member.waiting.get(source);
    if (events) events.push(event); else member.waiting.set(source, [event]);
    if (!queued) { queued = true; queueMicrotask(flush); }
  };
  const letGo = (member: Member, source: string, wall: number) => {
    for (const [key, id] of member.held) {
      if (!key.startsWith(`${source}\n`)) continue;
      member.held.delete(key);
      add(member, source, { kind: 'off', id, wall });
    }
  };
  const stopFor = (member: Member, source: string | null, wall: number) => {
    for (const key of [...member.held.keys()]) if (source === null || key.startsWith(`${source}\n`)) member.held.delete(key);
    member.send({ type: 'notesStop', source, wall });
  };
  const now = () => performance.timeOrigin + performance.now();

  // A lane a guest plays cannot also be handed over as sound.
  inputs.setTaken(source => playerOf(source) !== undefined);
  // A source that is gone is nobody's: whoever had it is told, and lets go of its notes.
  inputs.subscribe(() => {
    let changed = false;
    for (const member of members.values()) {
      const gone = member.holds.filter(hold => !inputs.sources().some(source => source.id === hold.id));
      if (gone.length === 0) continue;
      member.holds = member.holds.filter(hold => !gone.includes(hold));
      flush();
      for (const hold of gone) stopFor(member, hold.id, now());
      tell(member);
      changed = true;
    }
    if (changed) notify();
  });

  return {
    // A guest that lists 'notes' has loaded: it holds nothing yet. `send` posts a message to it.
    join(guestId: string, name: string, latencyMs: number, send: Member['send']) {
      members.set(guestId, { name, holds: [], leadMs: Math.min(MAX_INPUT_LEAD_MS, latencyMs + INPUT_LEAD_EXTRA_MS), send, held: new Map(), waiting: new Map() });
      notify();
    },
    // It was removed or loads again: every lane it played is Discobot's own from the next note.
    leave(guestId: string) { if (members.delete(guestId)) notify(); },
    // The whole list a guest now wants. It is answered every time with what it has.
    select(guestId: string, value: unknown): NotesHold[] {
      const member = members.get(guestId);
      if (!member) return [];
      if (Array.isArray(value)) {
        const sources = inputs.sources(), next: NotesHold[] = [];
        for (const entry of value.slice(0, sources.length)) {
          const asked = entry && typeof entry === 'object' ? entry as { id?: unknown; mode?: unknown } : {};
          const source = sources.find(candidate => candidate.id === asked.id);
          if (!source || (asked.mode !== 'play' && asked.mode !== 'listen') || next.some(hold => hold.id === source.id)) continue;
          // Only a synth lane can be played; anything else is listened to.
          const mode = asked.mode === 'play' && source.kind === 'synth' ? 'play' : 'listen';
          const player = playerOf(source.id);
          // Whoever has the lane keeps it, whether they play its notes or were handed its sound.
          if (mode === 'play' && ((player && player.guestId !== guestId) || inputs.get(source.id))) continue;
          next.push({ id: source.id, mode });
        }
        const same = JSON.stringify(next) === JSON.stringify(member.holds);
        const given = member.holds.filter(hold => !next.some(kept => kept.id === hold.id && kept.mode === hold.mode));
        // What has been sent may finish, but no key is left held in a guest that will not hear it let go.
        for (const hold of given) letGo(member, hold.id, now());
        if (given.length) flush();
        member.holds = next;
        tell(member);
        if (!same) notify();
      } else tell(member);
      return member.holds;
    },
    // "Play with <guest>" was chosen on a lane. The guest takes it by asking for it.
    offer(guestId: string, source: string) {
      if (playerOf(source) || inputs.get(source)) return;
      members.get(guestId)?.send({ type: 'offerNotes', source });
    },
    // The lane is taken back from whichever guest plays it.
    takeBack(source: string) {
      const player = playerOf(source), member = player && members.get(player.guestId);
      if (!member) return;
      flush();
      member.holds = member.holds.filter(hold => hold.id !== source);
      stopFor(member, source, now());
      tell(member);
      notify();
    },
    player: playerOf,
    plays: (guestId: string, source: unknown) => typeof source === 'string' && playerOf(source)?.guestId === guestId,
    // The sources guests play now, for an export to leave out.
    played: () => [...members.values()].flatMap(member => member.holds.filter(hold => hold.mode === 'play').map(hold => hold.id)),
    guests: () => [...members].map(([id, member]) => ({ id, name: member.name })),
    rename(guestId: string, name: string) { const member = members.get(guestId); if (member && member.name !== name) { member.name = name; notify(); } },
    late(guestId: string, ms: unknown) {
      const member = members.get(guestId);
      if (!member || typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return;
      member.leadMs = leadAfterLate(member.leadMs, ms);
    },
    latencyRaised(guestId: string, by: number) {
      const member = members.get(guestId);
      if (member && by > 0) member.leadMs = Math.min(MAX_INPUT_LEAD_MS, member.leadMs + by);
    },
    // How far ahead the scheduler must reach for the notes to be with every guest that has any in time.
    reachSeconds: () => Math.max(0, ...[...members.values()].filter(member => member.holds.length > 0).map(member => member.leadMs)) / 1000,

    // A note of a lane, to every guest that holds it. With a length it is whole; without one it is a
    // key now down, until `release`. `wall` is when it is to be heard in Discobot's mix.
    note(source: string, name: string, velocity: number, wall: number, durationMs?: number) {
      const note = noteNameToMidi(name), strength = unit(velocity);
      if (note === null || strength === 0) return;
      for (const member of members.values()) {
        if (!holds(member, source)) continue;
        const id = ++sequence;
        if (durationMs !== undefined) { add(member, source, { kind: 'note', id, note, velocity: strength, wall, durationMs: Math.max(1, durationMs) }); continue; }
        const key = `${source}\n${name}`, before = member.held.get(key);
        if (before !== undefined) add(member, source, { kind: 'off', id: before, wall });
        member.held.set(key, id);
        add(member, source, { kind: 'on', id, note, velocity: strength, wall });
      }
    },
    release(source: string, name: string, wall: number) {
      for (const member of members.values()) {
        const key = `${source}\n${name}`, id = member.held.get(key);
        if (id === undefined) continue;
        member.held.delete(key);
        add(member, source, { kind: 'off', id, wall });
      }
    },
    // A drum hit, to whoever listens to that drum and to whoever listens to the kit.
    drum(drum: DrumRow, velocity: number, wall: number) {
      const strength = unit(velocity);
      if (strength === 0) return;
      for (const member of members.values()) {
        for (const source of [`drum:${drum}`, 'drums']) if (holds(member, source)) add(member, source, { kind: 'drum', id: ++sequence, drum, velocity: strength, wall });
      }
    },
    // Stop: at `wall` the guests let go of what is held and drop what has not begun. For one source, or all.
    stop(source: string | null, wall: number) {
      flush();
      for (const member of members.values()) if (source === null ? member.holds.length > 0 : holds(member, source)) stopFor(member, source, wall);
    },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

export type GuestNotes = ReturnType<typeof createGuestNotes>;
// The app's one.
export const guestNotes = createGuestNotes(guestInputs);

// Where a lane takes the sound of the guest playing it: its own channel, behind its own level and pan
// (useSynthAudio). Set by the studio, read by the guest's unit.
let into: ((synthId: number) => Promise<AudioNode>) | null = null;
export const laneReturns = {
  set(next: typeof into) { into = next; },
  for: (source: string): Promise<AudioNode> => (into ? into(Number(source.slice('synth:'.length))) : Promise.reject(new Error('The lanes have no sound yet.'))),
};
