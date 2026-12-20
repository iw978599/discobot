import type { DrumRow, DrumState, MuteFlags, Scene } from '../types';

// The whole drum kit's own mute and solo, beside its Master level. They are apart from each drum's: the
// kit muted and unmuted leaves every drum's mute as it was. Soloed, it silences the synth lanes, the audio
// tracks and the guests, but for those soloed themselves and a guest the drums are played through. A lane's
// solo is among the lanes, as it always was, and does not silence the drums.
// Kept as `drumKitMix` on the project and `mutes.kit` in a scene, and absent while the kit is neither.

export const KIT_OPEN: MuteFlags = { muted: false, solo: false };

export function kitMixOf(value: unknown): MuteFlags | undefined {
  const input = value !== null && typeof value === 'object' ? value as Partial<MuteFlags> : {};
  const flags = { muted: input.muted === true, solo: input.solo === true };
  return flags.muted || flags.solo ? flags : undefined;
}

// The kit's flags in a scene: the scene's own where it keeps mutes, the project's where it is from before.
export const kitIn = (scene: Pick<Scene, 'mutes'> | null | undefined, kit?: MuteFlags): MuteFlags | undefined => (scene?.mutes ? scene.mutes.kit : kit);

// The drums as the kit's mute leaves them, for whatever plays or renders them by each drum's own.
export function heardDrums(state: DrumState, kit?: MuteFlags): DrumState {
  if (!kit?.muted) return state;
  return Object.fromEntries((Object.keys(state) as DrumRow[]).map(row => [row, { ...state[row], muted: true }])) as DrumState;
}

// The lanes as the kit's solo leaves them, in the same way.
export function heardLanes<T extends { muted?: boolean; solo?: boolean }>(lanes: T[], kit?: MuteFlags): T[] {
  return kit?.solo ? lanes.map(lane => (lane.solo ? lane : { ...lane, muted: true })) : lanes;
}
