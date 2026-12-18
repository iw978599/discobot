import type { Automation } from '../types';
import { automationAt, rampAt } from './automation';
import { playhead, type PlayheadLane } from './playhead';

// What a unit's knobs show while the song plays (docs/PROJECT_AUTOMATION_PLAN.md, stage 4): a knob whose
// parameter is automated shows the value that plays on the step being heard. It is derived from the
// playhead (the scheduler writes it when a step is heard, look-ahead honoured) and the automation, so
// nothing is set from the scheduler and only the knobs concerned are rendered, and only when what they show
// changes. The sound and the stored project are never touched.
// A lane's knobs follow its own playhead, the effects' the 'fx' one, a drum's the 'drums' one; the song's
// envelopes (stage 6) follow the 'song' playhead, the song's tick, which the scheduler writes in Song mode only.
export interface AutomationView {
  lane: PlayheadLane;
  automation: Automation | undefined;
  ramps: readonly string[] | undefined;
  perBar: number;
  playing: boolean;
  // The song's envelopes for this unit's parameters, by key, at a song tick: they win over the step's value.
  envelopes?: { keys: ReadonlySet<string>; at: (tick: number) => Record<string, number> };
  // How a value is written on the knob, for parameters that are not a lane's.
  describe?: (key: string, value: number) => string;
}

// The value a parameter has on the step heard, or null: not playing, in a count-in, or a step with no value
// (the knob's own setting is what plays).
export function shownAutomated(view: AutomationView | null, key: string, step: number, songTick = -1): number | null {
  if (!view || !view.playing) return null;
  if (songTick >= 0 && view.envelopes?.keys.has(key)) {
    const value = view.envelopes.at(songTick)[key];
    if (value !== undefined) return value;
  }
  if (step < 0 || !view.automation?.[key]) return null;
  return automationAt(view.automation, step, rampAt(view.ramps, view.perBar))[key] ?? null;
}

// The 'song' playhead is the song's tick while Song mode plays with envelopes, and -1 otherwise.
export const SONG_PLAYHEAD = 'song';

// The outside store one knob subscribes to: `subscribe` is the unit's playhead (and the song's, for a
// parameter with an envelope), `get` a plain number or null.
export function automatedValueSource(view: AutomationView | null, key: string) {
  const enveloped = Boolean(view?.envelopes?.keys.has(key));
  return {
    subscribe: (listener: () => void) => {
      if (!view) return () => {};
      const stops = [playhead.subscribe(view.lane, listener), ...(enveloped ? [playhead.subscribe(SONG_PLAYHEAD, listener)] : [])];
      return () => stops.forEach(stop => stop());
    },
    get: () => (view ? shownAutomated(view, key, playhead.get(view.lane), enveloped ? playhead.get(SONG_PLAYHEAD) : -1) : null),
  };
}
