import type { Scene } from '../types';

// A scene's tempo changing as it plays (docs/PROJECT_AUTOMATION_PLAN.md, stage 5): it starts at the
// scene's own tempo, or the project's, and moves in even steps, one each sixteenth, to `tempoTo` on
// its last sixteenth. Live playback and every export ask this file, so they agree tick for tick.
// A scene without `tempoTo` keeps one tempo, as every scene did before.

export type ScenePace = Pick<Scene, 'tempo' | 'tempoTo'>;

// The tempo a pass through a scene starts at.
export const startTempo = (pace: ScenePace | undefined, project: number): number =>
  (pace?.tempo !== undefined && pace.tempo > 0 ? pace.tempo : project > 0 ? project : 120);

export const ramps = (pace: ScenePace | undefined): boolean => pace?.tempoTo !== undefined && pace.tempoTo > 0;

// The tempo of tick `tick` (a 32nd note) of a pass `passTicks` long. Ticks past either end hold the
// end's tempo.
export function tempoAtTick(pace: ScenePace | undefined, project: number, tick: number, passTicks: number): number {
  const from = startTempo(pace, project);
  if (!ramps(pace)) return from;
  const sixteenths = Math.floor(passTicks / 2);
  if (sixteenths <= 1) return from;
  const step = Math.min(sixteenths - 1, Math.max(0, Math.floor(tick / 2)));
  return from + (pace!.tempoTo! - from) * step / (sixteenths - 1);
}

// Seconds of one tick at a tempo.
const tick = (tempo: number) => 7.5 / tempo;

// Seconds from the start of a pass to `ticks` into it, a fraction included.
export function passSecondsTo(pace: ScenePace | undefined, project: number, ticks: number, passTicks: number): number {
  if (!ramps(pace)) return Math.max(0, ticks) * tick(startTempo(pace, project));
  let seconds = 0, at = 0;
  for (; at + 1 <= ticks; at++) seconds += tick(tempoAtTick(pace, project, at, passTicks));
  return seconds + Math.max(0, ticks - at) * tick(tempoAtTick(pace, project, at, passTicks));
}

// How many ticks into a pass `seconds` reaches, a fraction included: the other way from passSecondsTo.
export function passTicksAt(pace: ScenePace | undefined, project: number, seconds: number, passTicks: number): number {
  if (!ramps(pace)) return Math.max(0, seconds) / tick(startTempo(pace, project));
  let left = Math.max(0, seconds), at = 0;
  for (;; at++) {
    const each = tick(tempoAtTick(pace, project, at, passTicks));
    if (left < each || at >= passTicks) return at + left / each;
    left -= each;
  }
}

// How much longer each tick of one bar of a pass lasts than at the project's tempo, for an export;
// undefined for a bar whose tempo does not move.
export function barTickScales(pace: ScenePace | undefined, project: number, bar: number, bars: number, perBar: number): number[] | undefined {
  if (!ramps(pace)) return undefined;
  return Array.from({ length: perBar }, (_, at) => project / tempoAtTick(pace, project, bar * perBar + at, bars * perBar));
}
