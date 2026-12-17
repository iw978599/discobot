import type { Automation } from '../types';
import { AUTOMATABLE, automationAt, rampAt, rampSubs, toUnit } from './automation';
import { RAMP_POINTS } from './automationRamps';
import { LANE_PARAMS } from './paramTargets';

// A lane's automation in a MIDI file (docs/PROJECT_AUTOMATION_PLAN.md, stage 3): each automated
// parameter is written as Control Change messages on the lane's channel. Where General MIDI has a
// controller for what the parameter is, that one; the rest take the undefined controllers and the
// general-purpose ones (14 to 31, 79 to 90, 102 to 109), so no two share a number and none is a bank,
// pedal, data-entry or channel-mode controller. One fixed number each: a file written today and one
// written later map the same. Changing a number changes every file exported after.
export const AUTOMATION_CC: Record<string, number> = {
  glide: 5, level: 7, pan: 10,
  lfo2Rate: 14, lfo2Depth: 15, osc2Detune: 16, osc2Semitones: 17, unisonDetune: 18, unisonMix: 19,
  fmRatio: 20, fmIndex: 21, filterAttack: 22, filterDecay: 23, filterSustain: 24, filterRelease: 25,
  resonance: 71, release: 72, attack: 73, cutoff: 74, decay: 75, lfo1Rate: 76, lfo1Depth: 77,
  sustain: 79, filterEnv: 80, drive: 81, keyTracking: 82, detune: 83,
  pulseWidth: 85, sub: 86, noise: 87, oscLevel: 88, ring: 89, osc2Level: 90,
  reverbSend: 91, auxBSend: 92, chorusSend: 93, delaySend: 94, auxASend: 95,
  ...Object.fromEntries(Array.from({ length: 8 }, (_, index) => [`surgeMacro${index + 1}`, 102 + index])),
};

export interface ControlChange { tick: number; data: number[] }

// A parameter's value as a controller value: its place in its range as a knob's travel has it (a
// frequency or a time by ratio), 0 to 127.
export const controllerValue = (key: string, value: number): number => Math.round(toUnit(LANE_PARAMS[key], value) * 127);

// The messages for one lane. `bars` is the lane's steps' count in each bar with the tick the bar
// starts on and how long it lasts, then that bar's automation and its ramped keys. A value goes where
// a step has one, and at the glide's points where the parameter is ramped (the points live playback
// sends); a step with none sends nothing, and a value the controller already has is not sent again.
export function automationControlChanges(channel: number, bars: Array<{ steps: number; start: number; length: number; automation?: Automation; ramps?: readonly string[] }>): ControlChange[] {
  const events: ControlChange[] = [], last = new Map<string, number>();
  for (const bar of bars) {
    if (!bar.automation) continue;
    const perStep = bar.length / Math.max(1, bar.steps);
    for (let step = 0; step < bar.steps; step += 1) {
      for (const sub of [0, ...rampSubs(bar.ramps, bar.automation)]) {
        const values = automationAt(bar.automation, step, rampAt(bar.ramps, bar.steps, sub));
        const tick = bar.start + Math.round((step + sub / RAMP_POINTS) * perStep);
        for (const key of AUTOMATABLE) {
          if (typeof values[key] !== 'number' || !(key in AUTOMATION_CC)) continue;
          const value = Math.max(0, Math.min(127, controllerValue(key, values[key])));
          if (last.get(key) === value) continue;
          last.set(key, value);
          events.push({ tick, data: [0xb0 | (channel & 0x0f), AUTOMATION_CC[key], value] });
        }
      }
    }
  }
  return events;
}
