import { createContext } from 'react';
import type { AutomationView } from '../services/automationView';

// The parameters of the lane a knob is in that its pattern holds automation for, by their names
// in `LANE_PARAMS`. A knob that says which parameter it is (`param`) marks itself when it is one
// of them: while the song plays, steps of the pattern set it, so it can sound different from
// where the knob points.
export const AutomatedParams = createContext<ReadonlySet<string>>(new Set());
export const AUTOMATED_HINT = 'Automated: while the song plays, its automation sets this, and the knob shows the value that plays. The knob itself is what plays where the automation has no value. See Automation under the steps, or the song’s Timeline.';

// Where the lane's playhead is and what its automation holds, for an automated knob to show the value that
// plays (`useAutomatedValue`). Null outside a lane.
export const AutomationPlayback = createContext<AutomationView | null>(null);
