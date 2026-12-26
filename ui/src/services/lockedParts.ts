import { isLaneId } from './lanes';
import type { Operation } from './projectOps';
import { parseTarget, type SongAutomation } from './songAutomation';

// The parts of a project one person in a live session can lock (docs/LIVE_SESSIONS_PLAN.md, "Locks"):
// a synth lane, or the drum machine as one. A part is named as its unit on the rack is (`data-unit`).
export type LockPart = string;
export const DRUMS_PART = 'drums';
export const lanePart = (synthId: number): LockPart => `synth-${synthId}`;
const laneOf = (part: LockPart): number | null => {
  const id = Number(/^synth-([1-9])$/.exec(part)?.[1]);
  return isLaneId(id) ? id : null;
};
export const isLockPart = (value: unknown): value is LockPart => typeof value === 'string' && (value === DRUMS_PART || laneOf(value) !== null);
export const partTitle = (part: LockPart) => (part === DRUMS_PART ? 'Drums' : `Synth ${laneOf(part)}`);

// The parts an edit changes: `all` for one that changes every lane and the drums. Tempo, the shared
// effects, the song's order and the like belong to nobody, and change none.
export function partsOf(op: Operation, songAutomation?: SongAutomation): LockPart[] | 'all' {
  switch (op.type) {
    case 'scene.delete': case 'scene.signature': case 'scene.replace': return 'all';
    case 'synth.create': return [];
    case 'scene.copyPart': return op.synthId !== undefined ? [lanePart(op.synthId)] : [DRUMS_PART];
    case 'songAutomation.add': case 'songAutomation.patch': case 'songAutomation.remove': {
      const now = songAutomation?.find(envelope => envelope.id === op.id)?.target;
      return [now, 'target' in op ? op.target : undefined].flatMap(target => {
        const parsed = parseTarget(target);
        return parsed?.kind === 'lane' ? [lanePart(parsed.lane)] : [];
      });
    }
  }
  if (op.type.startsWith('drum.')) return [DRUMS_PART];
  return 'synthId' in op && op.synthId !== undefined ? [lanePart(op.synthId)] : [];
}

type Loose = Record<string, any>;
const isRecord = (value: unknown): value is Loose => !!value && typeof value === 'object' && !Array.isArray(value);
const DRUM_KEYS = ['drumState', 'selectedDrumKitId', 'drumMasterVolume', 'drumSwing', 'drumSwingGrid', 'drumKitMix', 'drumFx'];
const LANE_SCENE_KEYS = ['lanes', 'laneBars', 'laneAutomation', 'laneAutomationRamps', 'laneLoops', 'links', 'sounds'];

const carry = (to: Loose, from: Loose, key: string | number) => { if (from[key] === undefined) delete to[key]; else to[key] = from[key]; };
// One entry of an object that may be absent, which it is again once it holds nothing.
function carryIn(to: Loose, from: Loose, field: string, key: string | number) {
  const next = { ...(to[field] ?? {}) };
  carry(next, from[field] ?? {}, key);
  if (Object.keys(next).length || field === 'lanes') to[field] = next; else delete to[field];
}

// Puts the given parts of `now` into `next`, a whole project about to replace it, so an undo or
// someone else's whole project leaves a locked part as it is. Both must have their scenes brought up
// to date and the same scene open, since a lane in the store is always the open scene's. `now` is not
// changed, but `next` shares what it is given.
export function keepParts(next: Loose, now: Loose, parts: LockPart[]) {
  if (!Array.isArray(next.synths) || !Array.isArray(next.scenes) || !Array.isArray(now.synths) || !Array.isArray(now.scenes)) return;
  for (const part of parts) {
    const lane = laneOf(part);
    if (lane === null) for (const key of DRUM_KEYS) carry(next, now, key);
    else {
      const kept = now.synths.find((synth: Loose) => synth.synthId === lane);
      if (!kept) continue;
      next.synths = [...next.synths.filter((synth: unknown) => isRecord(synth) && synth.synthId !== lane), kept].sort((a: Loose, b: Loose) => a.synthId - b.synthId);
      const mine = (entry: unknown) => isRecord(entry) && String(entry.target).startsWith(`lane:${lane}:`);
      const envelopes = [
        ...(Array.isArray(next.songAutomation) ? next.songAutomation.filter((entry: unknown) => !mine(entry)) : []),
        ...(now.songAutomation ?? []).filter(mine),
      ];
      if (envelopes.length) next.songAutomation = envelopes; else delete next.songAutomation;
    }
    for (const scene of next.scenes) {
      const kept = isRecord(scene) && now.scenes.find((entry: Loose) => entry.id === scene.id);
      if (!kept) continue;
      const mutes = { ...(scene.mutes ?? {}) };
      if (lane === null) {
        scene.drums = kept.drums;
        carry(mutes, kept.mutes ?? {}, 'drums');
        carry(mutes, kept.mutes ?? {}, 'kit');
      } else {
        for (const field of LANE_SCENE_KEYS) carryIn(scene, kept, field, lane);
        carryIn(mutes, kept.mutes ?? {}, 'lanes', lane);
      }
      if (Object.keys(mutes).length) scene.mutes = mutes; else delete scene.mutes;
    }
  }
}

// Whether putting `next` back would add, remove or re-time a scene, which changes every part.
export function changesScenes(next: Loose, now: Loose): boolean {
  const list = (project: Loose) => JSON.stringify((project.scenes as Loose[]).map(scene => [scene.id, scene.signature ?? '']).sort());
  return list(next) !== list(now);
}
