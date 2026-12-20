import { SynthCore } from './SynthCore';
import type { LanesWorkletEvent, LanesWorkletMessage } from '../workletMessages';

// The watchdog. Past TAILS_AT of the time, the ends of let-go notes are cut short,
// the quietest first, so that no lane has more than so many notes sounding (a held note is never cut). The
// lanes are only part of the audio thread's work, so this acts well before they alone would be late. Once a
// second has taken less than TAILS_BACK for a while, they are let ring a step longer; each time that proves too
// soon the while is doubled, so a song that needs it does not swing between the two.
const TAILS_AT = 0.5, TAILS_BACK = 0.35;
// Six saved next to nothing on a lane of strings; three took a quarter to a third off the heaviest lanes.
const TAIL_LIMITS = [Infinity, 5, 3];
const CALM_SECONDS = 8, MOST_CALM_SECONDS = 64;

// Every synth lane's voice in one place: what the one `lanes-processor` worklet runs. Lane N plays into
// output N - 1. A lane's core is made by the first message for it, so a lane that has never been sent
// anything costs nothing and is silent.
export class LaneHost {
  private lanes = new Map<number, SynthCore>();
  private spent = 0;
  private allowed = 0;
  private tails = 0;
  private mostSounding = 0;
  private calm = 0;
  private calmNeeded = CALM_SECONDS;

  constructor(private sampleRate: number, private count: number, private notify: (event: LanesWorkletEvent) => void = () => {}) {}

  receive({ lane: id, message }: LanesWorkletMessage): void {
    if (!Number.isInteger(id) || id < 1 || id > this.count) return;
    let core = this.lanes.get(id);
    if (!core) {
      this.lanes.set(id, core = new SynthCore(this.sampleRate));
      core.setTailLimit(TAIL_LIMITS[this.tails]);
    }
    if (message.type === 'params') core.setParams(message.params, message.time, message.keep);
    else if (message.type === 'unschedule') core.clearScheduledParams();
    else if (message.type === 'noteOn') core.noteOn(message);
    else if (message.type === 'noteOff') core.noteOff(message.note, message.id);
    else if (message.type === 'allNotesOff') core.allNotesOff(message.release);
    else if (message.type === 'sample') core.setSample(message.sample, message.time);
    else if (message.type === 'live') {
      if (message.bend !== undefined) core.setBend(message.bend);
      if (message.wheel !== undefined) core.setWheel(message.wheel);
      if (message.pressure !== undefined) core.setPressure(message.pressure);
    }
  }

  // `frame` is the first frame of the block on the audio context's clock.
  process(frame: number, outputs: Float32Array[][]): void {
    this.lanes.forEach((core, id) => {
      const output = outputs[id - 1];
      if (!output?.length) return;
      core.frame = frame;
      core.process(output[0], output[1] || output[0]);
      this.mostSounding = Math.max(this.mostSounding, core.sounding);
    });
  }

  // How long the last block took to make, in milliseconds, against the `frames` it was: looked at over each second.
  watch(milliseconds: number, frames: number): void {
    this.spent += Math.max(0, milliseconds);
    this.allowed += frames / this.sampleRate * 1000;
    if (this.allowed < 1000 - 1e-6) return;
    const share = this.spent / this.allowed;
    this.spent = 0;
    this.allowed = 0;
    this.watchTails(share);
  }

  // Cuts the ends of notes shorter, or lets them ring again. Not when no lane has enough notes sounding for it
  // to save anything.
  private watchTails(share: number): void {
    const most = this.mostSounding;
    this.mostSounding = 0;
    if (share > TAILS_AT) {
      this.calm = 0;
      if (this.tails + 1 >= TAIL_LIMITS.length || most <= TAIL_LIMITS[this.tails + 1]) return;
      this.setTails(this.tails + 1);
      return;
    }
    if (this.tails === 0) return;
    this.calm = share < TAILS_BACK ? this.calm + 1 : 0;
    if (this.calm >= this.calmNeeded) {
      this.calm = 0;
      this.calmNeeded = Math.min(MOST_CALM_SECONDS, this.calmNeeded * 2);
      this.setTails(this.tails - 1);
    }
  }

  private setTails(step: number): void {
    this.tails = step;
    this.lanes.forEach(core => core.setTailLimit(TAIL_LIMITS[step]));
    this.notify({ type: 'tails', short: step > 0 });
  }
}
