import { fastSinTurns, lfoShape, oscillator, polyBlep, wrap } from '../dsp';

// The loops a voice is made of. Each works on a run of samples (a chunk) and does one thing, so that the
// browser's compiler can keep it small and fast, and what does not change in a chunk is worked out once. They are
// in 64-bit numbers and in the order the sums have always been made in, so that the sound is the same to the last
// bit however the samples are divided into chunks (synthBlocks.test.ts).

export const CHUNK = 128;
export const buffer = (length = CHUNK) => new Float64Array(length);

// A value for every sample of a chunk, and whether it is the same for all of them.
export class Track {
  readonly at = buffer();
  steady = true;

  hold(value: number, length: number): void {
    this.at.fill(value, 0, length);
    this.steady = true;
  }
  // From `now` a little nearer `target` on each sample. Returns where it got to.
  glide(now: number, target: number, rate: number, length: number): number {
    if (now + (target - now) * rate === now) { this.hold(now, length); return now; }
    const { at } = this;
    for (let i = 0; i < length; i++) { now += (target - now) * rate; at[i] = now; }
    this.steady = false;
    return now;
  }
  // The same, arriving at last.
  settle(now: number, target: number, rate: number, length: number): number {
    if (now === target) { this.hold(now, length); return now; }
    const { at } = this;
    for (let i = 0; i < length; i++) {
      if (now !== target) now = Math.abs(target - now) < 1e-5 ? target : now + (target - now) * rate;
      at[i] = now;
    }
    this.steady = false;
    return now;
  }
}

// An LFO's phase through a chunk. Returns where it is at the end.
export function turn(out: Float64Array, phase: number, rate: number, length: number): number {
  for (let i = 0; i < length; i++) { phase += rate; if (phase >= 1) phase = wrap(phase); out[i] = phase; }
  return phase;
}

export function shape(out: Float64Array, type: string, phases: Float64Array, length: number): void {
  if (type === 'sine') for (let i = 0; i < length; i++) out[i] = fastSinTurns(phases[i]);
  else for (let i = 0; i < length; i++) out[i] = lfoShape(type, phases[i]);
}

// How far an oscillator may move in one sample.
export const MIN_STEP = 0.000001, MAX_STEP = 0.45;
const inRange = (step: number) => (step < MIN_STEP ? MIN_STEP : step > MAX_STEP ? MAX_STEP : step);

// Adds one copy of an oscillator. Its step is the note's (`steps`) times `ratio`, and for a second oscillator times
// `ratio2` and `bends` again. `phases[index]` is where the copy is.
export function addOscillator(
  out: Float64Array, length: number, type: string, phases: Float64Array, index: number, steps: Float64Array, ratio: number,
  second: boolean, ratio2: number, bends: Float64Array | null, widths: Float64Array | null, level: number, copyLevel: number,
): void {
  let phase = phases[index];
  if (type === 'sawtooth') {
    for (let i = 0; i < length; i++) {
      let step = inRange(steps[i] * ratio);
      if (second) step = inRange(bends ? step * ratio2 * bends[i] : step * ratio2);
      phase += step;
      if (phase >= 1) phase -= 1;
      let edge = 0;
      if (phase < step) { const t = phase / step; edge = t + t - t * t - 1; } else if (phase > 1 - step) { const t = (phase - 1) / step; edge = t * t + t + t + 1; }
      out[i] += (2 * phase - 1 - edge) * level * copyLevel;
    }
  } else if (type === 'square') {
    for (let i = 0; i < length; i++) {
      let step = inRange(steps[i] * ratio);
      if (second) step = inRange(bends ? step * ratio2 * bends[i] : step * ratio2);
      phase += step;
      if (phase >= 1) phase -= 1;
      const width = widths ? widths[i] : 0.5, falling = phase - width;
      out[i] += ((phase < width ? 1 : -1) + polyBlep(phase, step) - polyBlep(falling < 0 ? falling + 1 : falling, step)) * level * copyLevel;
    }
  } else {
    const triangle = type === 'triangle';
    for (let i = 0; i < length; i++) {
      let step = inRange(steps[i] * ratio);
      if (second) step = inRange(bends ? step * ratio2 * bends[i] : step * ratio2);
      phase += step;
      if (phase >= 1) phase -= 1;
      out[i] += (triangle ? 1 - 4 * Math.abs(phase - 0.5) : fastSinTurns(phase)) * level * copyLevel;
    }
  }
  phases[index] = phase;
}

// A copy of both oscillators where the second starts again with the first (sync) or the two are multiplied (ring).
export function addJoined(
  out: Float64Array, length: number, type1: string, type2: string, phase1: Float64Array, phase2: Float64Array, index: number, steps: Float64Array, ratio: number,
  ratio2: number, bends: Float64Array | null, widths: Float64Array, sync: boolean, level1: number, level2: number, ring: number, copyLevel: number,
): void {
  for (let i = 0; i < length; i++) {
    const step1 = inRange(steps[i] * ratio);
    phase1[index] = wrap(phase1[index] + step1);
    const first = oscillator(type1, phase1[index], step1, widths[i]);
    out[i] += first * level1 * copyLevel;
    const step2 = inRange(step1 * ratio2 * (bends ? bends[i] : 1));
    // Synced, it starts again when the first has just come round, as far into its wave as the first is past the
    // start of its own, so the restart does not jitter from sample to sample.
    phase2[index] = sync && phase1[index] < step1 ? (phase1[index] / step1 * step2) % 1 : wrap(phase2[index] + step2);
    const second = oscillator(type2, phase2[index], step2);
    out[i] += second * level2 * copyLevel;
    if (ring > 0) out[i] += first * second * ring * copyLevel;
  }
}

// Four operators, two pairs, joined as `algorithm` says. `depths` is how hard each shakes the next.
export function addOperators(
  out: Float64Array, length: number, algorithm: number, phases: Float64Array, steps: Float64Array, ratio: number, depths: Float64Array, feedback: number, last: number,
): number {
  let a = phases[0], b = phases[1], c = phases[2], d = phases[3];
  for (let i = 0; i < length; i++) {
    const step = steps[i], depth = depths[i];
    a = wrap(a + step);
    b = wrap(b + step * ratio);
    c = wrap(c + step * 1.003);
    d = wrap(d + step * ratio);
    const opD = fastSinTurns(d + last * feedback * (2.5 / (2 * Math.PI)));
    last = opD;
    if (algorithm === 0) out[i] = fastSinTurns(a + depth * fastSinTurns(b + depth * fastSinTurns(c + depth * 0.5 * opD)));
    else if (algorithm === 1) out[i] = 0.5 * (fastSinTurns(a + depth * fastSinTurns(b)) + fastSinTurns(c + depth * opD));
    else if (algorithm === 2) out[i] = fastSinTurns(a + depth * (fastSinTurns(b) + fastSinTurns(c) + opD) / 2);
    else out[i] = 0.4 * (fastSinTurns(a) + fastSinTurns(c) + depth * (fastSinTurns(b) + opD));
  }
  phases[0] = a; phases[1] = b; phases[2] = c; phases[3] = d;
  return last;
}

// Single cycles end to end, `frame` samples each: read as an oscillator, each held and then crossfaded into the
// next over the last `fade` of its turn. Returns which cycle it has reached.
export function readCycles(
  out: Float64Array, length: number, data: Float32Array, frame: number, frames: number, scan: number, fade: number, phases: Float64Array, steps: Float64Array, position: number,
): number {
  let phase = phases[0];
  for (let i = 0; i < length; i++) {
    phase = wrap(phase + steps[i]);
    const place = phase * frame, index = Math.floor(place), next = (index + 1) % frame, part = place - index;
    const cycle = Math.floor(position) % frames, first = cycle * frame;
    let source = data[first + index] + (data[first + next] - data[first + index]) * part;
    if (frames > 1) {
      const turned = position - Math.floor(position);
      const blend = fade <= 0 ? 0 : Math.max(0, Math.min(1, (turned - (1 - fade)) / fade));
      if (blend > 0) {
        const after = ((cycle + 1) % frames) * frame;
        source += (data[after + index] + (data[after + next] - data[after + index]) * part - source) * blend;
      }
      position = (position + scan) % frames;
    }
    out[i] = source;
  }
  phases[0] = phase;
  return position;
}
