// The edits a project accepts, as data. `LocalProjectService.apply` is the one way in; the
// reducers that carry them out are in projectReducers.ts. See docs/TYPED_STORE_PLAN.md.
import type { MuteFlags } from '../types';
import type {
  DrumRow, ExtraDrum, DrumKitId, DrumSettings, DrumState, EffectsLoopState, FxSendLevels, LaneSound, Pattern, Scene, Song,
  SynthModelId, SynthModelParams, SynthParameters,
} from '../types';
import type { SwingGrid } from './grooves';
import type { Guest } from './guests';
import type { AudioClip, AudioTrack, ClipPatch, TrackPatch } from './audioTracks';
import type { SongAutomation, SongPoint } from './songAutomation';
import type { ProjectLane } from './localService';

export type DeepPartial<T> = T extends readonly unknown[] ? T : T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T;
export type DrumFxState = { sends: FxSendLevels; returnLevel: number };
// What can be changed on a guest. Each is changed only when it is there, and checked.
export type GuestPatch = Partial<Pick<Guest, 'name' | 'volume' | 'muted' | 'state' | 'sends'>>;

// Where an operation came from: an edit made here, one received from someone else, or undo and redo.
export type Origin = 'local' | 'remote' | 'history';

// An operation carries every id it creates, and nothing in it is read from the clock, so the
// same operation applied to the same project gives the same project anywhere.
export type Operation =
  | { type: 'tempo.set'; tempo: number }
  | { type: 'drum.swing'; swing: number; grid?: SwingGrid }
  | { type: 'drum.masterVolume'; volume: number }
  | { type: 'drum.kitMix'; muted?: boolean; solo?: boolean }
  | { type: 'drum.kit'; kitId: string; applyDefaults?: boolean }
  | { type: 'drum.state'; state: unknown }
  | { type: 'drum.reset' }
  | { type: 'drum.bars'; bars: number }
  | { type: 'drum.copyBar'; from: number; to: number[] }
  | { type: 'drum.step'; instrument: DrumRow; step: number; active: boolean }
  | { type: 'drum.stepVelocity'; instrument: DrumRow; step: number; velocity: number }
  | { type: 'drum.automation'; instrument: DrumRow; key: string; steps: number[]; values: Array<number | null> }
  // One setting's ramp (a glide from step to step instead of a held value) on or off (docs/PROJECT_AUTOMATION_PLAN.md, stage 2).
  | { type: 'drum.automationRamp'; instrument: DrumRow; key: string; on: boolean }
  | { type: 'drum.stepDetail'; instrument: DrumRow; step: number; probability?: number; ratchet?: number }
  | { type: 'drum.settings'; instrument: DrumRow; settings: Partial<DrumSettings> }
  | { type: 'drum.sample'; instrument: DrumRow; sampleId?: string }
  | { type: 'drum.mix'; instrument: DrumRow; muted?: boolean; solo?: boolean }
  // A row after the eight drums, by its id (made by the caller, as live sessions need), and its removal.
  | { type: 'drum.addRow'; row: ExtraDrum }
  | { type: 'drum.removeRow'; row: ExtraDrum }
  | { type: 'drum.fx'; patch: DeepPartial<DrumFxState> }
  | { type: 'effects.set'; patch: DeepPartial<EffectsLoopState> }
  | { type: 'synth.create'; synthId?: number }
  | { type: 'synth.remove'; synthId: number }
  | { type: 'synth.params'; synthId: number; patch: DeepPartial<SynthParameters> }
  | { type: 'synth.model'; synthId: number; modelId?: SynthModelId; modelParams?: Partial<SynthModelParams> }
  | { type: 'synth.mix'; synthId: number; muted?: boolean; solo?: boolean }
  | { type: 'synth.swing'; synthId: number; swing: boolean }
  | { type: 'synth.name'; synthId: number; name: string }
  | { type: 'lanes.order'; order: number[] }
  | { type: 'synth.preset'; synthId: number; preset: string }
  | { type: 'synth.prefs'; synthId: number; octaveShift?: number; keyboardMode?: 'keyboard' | 'piano-roll' }
  | { type: 'pattern.write'; synthId: number; patternId: string; patch: Partial<Pattern> }
  | { type: 'transport.play'; synthId: number; patternId?: string }
  | { type: 'transport.stop'; synthId: number; patternId?: string }
  | { type: 'scene.select'; sceneId: string }
  | { type: 'scene.delete'; sceneId: string }
  | { type: 'scene.create'; sceneId: string; name?: string; empty?: boolean }
  | { type: 'scene.rename'; sceneId: string; name: string }
  | { type: 'scene.color'; sceneId: string; color?: string }
  // A scene's own tempo; none plays it at the project's.
  | { type: 'scene.tempo'; sceneId: string; tempo?: number }
  // The tempo a scene moves to by its end; none keeps one tempo (docs/PROJECT_AUTOMATION_PLAN.md, stage 5).
  | { type: 'scene.tempoTo'; sceneId: string; tempoTo?: number }
  | { type: 'scene.move'; sceneId: string; to: number }
  // Some steps of one effects knob's automation in the open scene given values, or null to take one off (docs/PROJECT_AUTOMATION_PLAN.md).
  | { type: 'scene.fxAutomation'; key: string; steps: number[]; values: Array<number | null> }
  // One effects knob's ramp in the open scene on or off.
  | { type: 'scene.fxAutomationRamp'; key: string; on: boolean }
  // The open scene's time signature: one of the six, with every lane and the drum grid resized to it.
  | { type: 'scene.signature'; signature: string }
  // One part of the open scene, a lane's notes or one drum's row, put into another scene.
  | { type: 'scene.copyPart'; toSceneId: string; synthId?: number; drum?: DrumRow }
  // A lane's part of the open scene shared with another scene, and no longer shared (docs/agents/editing.md).
  | { type: 'scene.link'; toSceneId: string; synthId: number; linkId: string }
  | { type: 'scene.unlink'; synthId: number }
  | { type: 'scene.replace'; scenes?: unknown; currentSceneId?: string; song?: unknown }
  // Whether the open scene has a sound of its own for a lane (docs/SCENE_SOUNDS_PLAN.md).
  | { type: 'scene.sound'; synthId: number; own: boolean }
  | { type: 'song.set'; entries?: unknown; loop?: boolean }
  | { type: 'guest.add'; guestId: string; url: string; name?: string }
  | { type: 'guest.patch'; guestId: string; patch: GuestPatch }
  | { type: 'guest.remove'; guestId: string }
  // Audio tracks on the timeline (services/audioTracks.ts). A clip is named by its id alone, which is unique in the project.
  | { type: 'track.add'; trackId: string; name?: string }
  | { type: 'track.patch'; trackId: string; patch: TrackPatch }
  | { type: 'track.remove'; trackId: string }
  | { type: 'clip.add'; trackId: string; clip: AudioClip }
  | { type: 'clip.patch'; clipId: string; patch: ClipPatch & { trackId?: string } }
  | { type: 'clip.remove'; clipId: string }
  // Automation laid along the song (services/songAutomation.ts): an envelope is named by its id, made by the caller.
  | { type: 'songAutomation.add'; id: string; target: string }
  | { type: 'songAutomation.patch'; id: string; points?: SongPoint[]; target?: string }
  | { type: 'songAutomation.remove'; id: string };

export type OpType = Operation['type'];

type DrumAnswer = { drumState: DrumState };
type GuestAnswer = { guests: Guest[] };
type TrackAnswer = { audioTracks: AudioTrack[] };
type SongAutomationAnswer = { songAutomation: SongAutomation };
type SceneAnswer = {
  scenes: Scene[]; song: Song; currentSceneId: string;
  // Each lane as the open scene has it: its steps, mutes and sound, and its shared sound while the scene has its own.
  synths: Array<{ synthId: number; pattern: Pattern; muted: boolean; solo: boolean; synthParams: SynthParameters; synthModelId: SynthModelId; synthModelParams: SynthModelParams; preset?: string; shared?: LaneSound }>;
  drumState: DrumState; guests: Guest[];
  drumKitMix?: MuteFlags;
};
type Total<T extends Record<OpType, unknown>> = T;
// What each operation answers when it is accepted: exactly what its route answered.
type OpResults = Total<{
  'tempo.set': { tempo: number };
  'drum.swing': { swing: number; grid: SwingGrid };
  'drum.masterVolume': { volume: number };
  'drum.kitMix': MuteFlags;
  'drum.kit': { selectedDrumKitId: DrumKitId; drumState: DrumState };
  'drum.state': DrumAnswer;
  'drum.reset': DrumAnswer;
  'drum.bars': DrumAnswer;
  'drum.copyBar': DrumAnswer;
  'drum.step': DrumAnswer;
  'drum.stepVelocity': DrumAnswer;
  'drum.stepDetail': DrumAnswer;
  'drum.automation': DrumAnswer;
  'drum.automationRamp': DrumAnswer;
  'drum.settings': DrumAnswer;
  'drum.sample': DrumAnswer;
  'drum.mix': DrumAnswer;
  'drum.fx': { drumFx: DrumFxState };
  'effects.set': { effectsLoop: EffectsLoopState };
  'synth.create': ProjectLane;
  'synth.remove': { synthId: number };
  'synth.params': SynthParameters;
  'synth.model': { synthId: number; modelId: SynthModelId; modelParams: SynthModelParams };
  'synth.mix': { synthId: number; muted: boolean; solo: boolean };
  'synth.swing': { synthId: number; swing: boolean };
  'synth.name': { synthId: number; name: string };
  'lanes.order': { order: number[] };
  'synth.preset': { synthId: number; preset: string };
  'synth.prefs': ProjectLane;
  'pattern.write': Pattern;
  'transport.play': { success: boolean };
  'transport.stop': { success: boolean };
  'scene.select': SceneAnswer;
  'scene.delete': SceneAnswer;
  'scene.create': SceneAnswer;
  'scene.rename': SceneAnswer;
  'scene.color': SceneAnswer;
  'scene.tempo': SceneAnswer;
  'scene.tempoTo': SceneAnswer;
  'scene.move': SceneAnswer;
  'scene.fxAutomation': SceneAnswer;
  'scene.fxAutomationRamp': SceneAnswer;
  'scene.signature': SceneAnswer;
  'drum.addRow': SceneAnswer;
  'drum.removeRow': SceneAnswer;
  'scene.copyPart': SceneAnswer;
  'scene.link': SceneAnswer;
  'scene.unlink': SceneAnswer;
  'scene.replace': SceneAnswer;
  'scene.sound': SceneAnswer;
  'song.set': SceneAnswer;
  'guest.add': GuestAnswer;
  'guest.patch': GuestAnswer;
  'guest.remove': GuestAnswer;
  'track.add': TrackAnswer;
  'track.patch': TrackAnswer;
  'track.remove': TrackAnswer;
  'clip.add': TrackAnswer;
  'clip.patch': TrackAnswer;
  'clip.remove': TrackAnswer;
  'songAutomation.add': SongAutomationAnswer;
  'songAutomation.patch': SongAutomationAnswer;
  'songAutomation.remove': SongAutomationAnswer;
}>;
export type OpResult<T extends OpType> = OpResults[T];

// What were answers of 400, 404 and 409. A refused operation has changed nothing.
export type Rejected = { ok: false; status: 400 | 404 | 409; error: string };
export type Applied<V> = { ok: true; value: V } | Rejected;
// What a reducer hands back: the answer, whether to save, and the event to send.
export type Outcome<V> = Applied<V> & { save?: boolean; event?: { type: string; data: unknown } };
// What `subscribeOps` listeners are told, once for each accepted operation.
export interface OpNotice { op: Operation; origin: Origin; saved: boolean }

// What kind of state each operation changes. `save`: an accepted one schedules a save.
// `undoable`: it begins or joins an undo step (`undoHistory.ts`); an undo puts back the whole
// project apart from what `restoreContent` in `localService.ts` keeps. `share`: it would be sent
// to someone editing the same project. Playing is not project state, and a lane's octave and
// keyboard are this person's view of it. Opening a scene is moving about, not an edit; a lane is
// made when a project is opened as well as by hand; a guest's settings come from the guest.
// Opening a scene is not shared either: each person opens their own, and every edit sent says
// the scene it was made in (`liveSession.ts`).
export const OP_META: Record<OpType, { save: boolean; undoable: boolean; share: boolean }> = {
  'tempo.set': { save: true, undoable: true, share: true },
  'drum.swing': { save: true, undoable: true, share: true },
  'drum.masterVolume': { save: true, undoable: true, share: true },
  'drum.kitMix': { save: true, undoable: true, share: true },
  'drum.kit': { save: true, undoable: true, share: true },
  'drum.state': { save: true, undoable: true, share: true },
  'drum.reset': { save: true, undoable: true, share: true },
  'drum.bars': { save: true, undoable: true, share: true },
  'drum.copyBar': { save: true, undoable: true, share: true },
  'drum.step': { save: true, undoable: true, share: true },
  'drum.stepVelocity': { save: true, undoable: true, share: true },
  'drum.stepDetail': { save: true, undoable: true, share: true },
  'drum.automation': { save: true, undoable: true, share: true },
  'drum.automationRamp': { save: true, undoable: true, share: true },
  'drum.settings': { save: true, undoable: true, share: true },
  'drum.sample': { save: true, undoable: true, share: true },
  'drum.mix': { save: true, undoable: true, share: true },
  'drum.addRow': { save: true, undoable: true, share: true },
  'drum.removeRow': { save: true, undoable: true, share: true },
  'drum.fx': { save: true, undoable: true, share: true },
  'effects.set': { save: true, undoable: true, share: true },
  'synth.create': { save: true, undoable: false, share: true },
  'synth.remove': { save: true, undoable: true, share: true },
  'synth.params': { save: true, undoable: true, share: true },
  'synth.model': { save: true, undoable: true, share: true },
  'synth.mix': { save: true, undoable: true, share: true },
  'synth.swing': { save: true, undoable: true, share: true },
  'synth.name': { save: true, undoable: true, share: true },
  'lanes.order': { save: true, undoable: true, share: true },
  'synth.preset': { save: true, undoable: true, share: true },
  'synth.prefs': { save: true, undoable: false, share: false },
  'pattern.write': { save: true, undoable: true, share: true },
  'transport.play': { save: false, undoable: false, share: false },
  'transport.stop': { save: false, undoable: false, share: false },
  'scene.select': { save: true, undoable: false, share: false },
  'scene.delete': { save: true, undoable: true, share: true },
  'scene.create': { save: true, undoable: true, share: true },
  'scene.rename': { save: true, undoable: true, share: true },
  'scene.color': { save: true, undoable: true, share: true },
  'scene.tempo': { save: true, undoable: true, share: true },
  'scene.tempoTo': { save: true, undoable: true, share: true },
  'scene.fxAutomation': { save: true, undoable: true, share: true },
  'scene.fxAutomationRamp': { save: true, undoable: true, share: true },
  'scene.move': { save: true, undoable: true, share: true },
  'scene.signature': { save: true, undoable: true, share: true },
  'scene.copyPart': { save: true, undoable: true, share: true },
  'scene.link': { save: true, undoable: true, share: true },
  'scene.unlink': { save: true, undoable: true, share: true },
  'scene.replace': { save: true, undoable: true, share: true },
  'scene.sound': { save: true, undoable: true, share: true },
  'song.set': { save: true, undoable: true, share: true },
  'guest.add': { save: true, undoable: false, share: true },
  'guest.patch': { save: true, undoable: false, share: true },
  'guest.remove': { save: true, undoable: false, share: true },
  'track.add': { save: true, undoable: true, share: true },
  'track.patch': { save: true, undoable: true, share: true },
  'track.remove': { save: true, undoable: true, share: true },
  'clip.add': { save: true, undoable: true, share: true },
  'clip.patch': { save: true, undoable: true, share: true },
  'clip.remove': { save: true, undoable: true, share: true },
  'songAutomation.add': { save: true, undoable: true, share: true },
  'songAutomation.patch': { save: true, undoable: true, share: true },
  'songAutomation.remove': { save: true, undoable: true, share: true },
};
