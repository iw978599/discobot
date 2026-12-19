import type { NoteOnMessage, SynthSample } from './synth/SynthCore';
import type { VoiceParams } from './synth/voiceParams';
import type { DrumHitMessage, DrumRecordings, DrumSample } from './drums/DrumCore';
import type { DrumRow } from './types';

// What the page sends to each audio processor. The hooks that send and the worklet that
// receives both use these, so a field renamed on one side is a compile error, not a sound
// that quietly stops.

export type SynthWorkletMessage =
  // With a time (seconds on the audio clock) the change is made then, not now: automation. `keep`,
  // a scene's own sound, is made at once instead of forgotten by `unschedule`.
  | { type: 'params'; params: Partial<VoiceParams>; time?: number; keep?: boolean }
  // forgets the timed changes that have not happened yet
  | { type: 'unschedule' }
  // null takes the lane's recording away, and it plays its oscillators; with a time, then
  | { type: 'sample'; sample: SynthSample | null; time?: number }
  | ({ type: 'noteOn' } & NoteOnMessage)
  | { type: 'noteOff'; note: string; id?: number }
  // A controller's pitch bend (-1 to 1), mod wheel and aftertouch (0 to 1): live gestures, never part of the sound
  | { type: 'live'; bend?: number; wheel?: number; pressure?: number }
  | { type: 'allNotesOff'; release?: number }
  // The Surge patch the lane plays when its engine is 'surge': a whole .fxp file, from `time` if given
  | { type: 'surgePatch'; patch: string; bytes: Uint8Array; time?: number };

// What the page sends the one `lanes-processor`, which plays every synth lane: a lane's message
// with the lane's number (1 to 5), which is also its output's number plus one.
export type LanesWorkletMessage = { lane: number; message: SynthWorkletMessage };
// Surge's compiled module (a WebAssembly.Module), sent once, the first time a lane plays Surge.
export type SurgeModuleMessage = { type: 'surgeModule'; module: unknown };

// What the lanes processor tells the page. `tails`: whether the ends of notes are being cut short to keep
// up. The rest is about Surge. `surgeShed`: those lanes were held to fewer
// notes to keep up; `surgeMuted`: that lane still could not, and was silenced; `surgeRefused`: two
// lanes already play Surge; `surgeFailed`: Surge could not be made or loaded.
export type LanesWorkletEvent =
  | { type: 'tails'; short: boolean }
  | { type: 'surgeReady' }
  | { type: 'surgeShed'; lanes: number[] }
  | { type: 'surgeMuted' | 'surgeRefused' | 'surgeFailed'; lane: number };

export type DrumWorkletMessage =
  | ({ type: 'hit' } & DrumHitMessage)
  // null puts the lane back on its synthesized voice
  | { type: 'sample'; instrument: DrumRow; sample: DrumSample | null }
  // the recordings the cymbal lane plays, by kind of cymbal
  | { type: 'cymbals'; cymbals: DrumRecordings }
  | { type: 'stopAll' };

export type GuestPlayerMessage =
  // `frame` is where the block starts on the audio context's clock
  | { type: 'block'; frame: number; left: Float32Array; right: Float32Array }
  | { type: 'clear' };

// What the guest tap sends the page: a block of a voice handed to a guest, starting at `frame` on
// the audio context's clock. It runs the other way from the rest, from the worklet to the page.
export type GuestTapMessage = { type: 'block'; frame: number; left: Float32Array; right: Float32Array };
export const GUEST_TAP_FRAMES = 1024;
// What the page sends the tap back: the two buffers of a block it has finished with, transferred,
// so the tap fills them again instead of making new ones on the audio thread for every block.
export type GuestTapReturn = { type: 'return'; left: Float32Array; right: Float32Array };
