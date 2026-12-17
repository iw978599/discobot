import type { Automation } from '../types';
import { automationAt, rampAt } from './automation';
import { playhead } from './playhead';

// What a lane's knobs show while the song plays (docs/PROJECT_AUTOMATION_PLAN.md, stage 4): a knob whose
// parameter is automated shows the value the voice is playing on the step being heard. It is derived from the
// playhead (the scheduler writes it when a step is heard, look-ahead honoured) and the lane's automation, so
// nothing is set from the scheduler and only the knobs concerned are rendered, and only when what they show
// changes. The sound and the stored project are never touched.
export interface AutomationView {
  lane: number;
  automation: Automation | undefined;
  ramps: readonly string[] | undefined;
  perBar: number;
  playing: boolean;
}

// The value a parameter has on the step heard, or null: not playing, in a count-in, or a step with no value
// (the knob's own setting is what plays).
export function shownAutomated(view: AutomationView | null, key: string, step: number): number | null {
  if (!view || !view.playing || step < 0 || !view.automation?.[key]) return null;
  return automationAt(view.automation, step, rampAt(view.ramps, view.perBar))[key] ?? null;
}

// The outside store one knob subscribes to: `subscribe` is the lane's playhead, `get` a plain number or null.
export function automatedValueSource(view: AutomationView | null, key: string) {
  return {
    subscribe: (listener: () => void) => (view ? playhead.subscribe(view.lane, listener) : () => {}),
    get: () => (view ? shownAutomated(view, key, playhead.get(view.lane)) : null),
  };
}
