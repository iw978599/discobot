import type { DrumInstrument, DrumRow, DrumState, MuteFlags, SequencerStep } from '../types';
import { stepNotes } from './noteScheduling';

// What the lamps on a narrow screen's bar of units show: whether a unit is muted, and whether
// the step its playhead is on is one it sounds. Chance is left out: a step that may play counts.
export interface ActivityLane {
  id: number;
  // what the lane is called, where it has been named
  name?: string;
  muted?: boolean;
  solo?: boolean;
  isPlaying?: boolean;
  pattern?: { steps: SequencerStep[] } | null;
}

// A lane is heard when it is not muted and neither another lane nor the drum kit has been soloed over it.
export function laneHeard(lanes: Array<Pick<ActivityLane, 'id' | 'muted' | 'solo'>>, id: number, kit?: MuteFlags): boolean {
  const lane = lanes.find(entry => entry.id === id);
  if (!lane || lane.muted) return false;
  return Boolean(lane.solo) || !(kit?.solo || lanes.some(entry => entry.solo));
}

export function laneSounds(lanes: ActivityLane[], id: number, step: number, kit?: MuteFlags): boolean {
  const lane = lanes.find(entry => entry.id === id);
  if (!lane?.isPlaying || !laneHeard(lanes, id, kit)) return false;
  return stepNotes(lane.pattern?.steps[step]).length > 0;
}

const tracks = (state: DrumState) => (Object.keys(state) as DrumInstrument[]).map(instrument => state[instrument]);

// A drum is heard when neither it nor the whole kit is muted, and no other drum has been soloed over it.
export function drumHeard(state: DrumState, row: DrumRow, kit?: MuteFlags): boolean {
  const track = state[row];
  if (!track || track.muted || kit?.muted) return false;
  return Boolean(track.solo) || !tracks(state).some(entry => entry.solo);
}

// The drums are muted as a unit when the kit is (kitMix.ts), or when every one of them is.
export function drumsMuted(state: DrumState, kit?: MuteFlags): boolean {
  return kit?.muted === true || tracks(state).every(track => track.muted);
}

export function drumsSound(state: DrumState, step: number, kit?: MuteFlags): boolean {
  if (kit?.muted) return false;
  const all = tracks(state), solo = all.some(track => track.solo);
  return all.some(track => Boolean(track.steps[step]) && !track.muted && (!solo || track.solo));
}
