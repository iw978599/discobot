export const finiteClamp = (value: number, min: number, max: number, fallback = min): number =>
  Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

// A phase taken back into 0..1: the same number as phase % 1 for any phase that is not below
// -1, bit for bit (taking a whole number off leaves a fraction that is exactly representable), but
// without the remainder, which is slow and is asked for by every voice on every sample.
export const wrap = (phase: number): number => (phase >= 1 ? phase - Math.floor(phase) : phase);

// Fast stand-ins for the maths a voice asks for on every sample (asked for by the owner on
// 2026-12-17, "we can afford a slight tweak to sounds"): tanh, tan, 2 ** x and sin were about two
// thirds of a voice's time (docs/PROJECT_AUTOMATION_PLAN.md, the end). Each is a rational function or
// a polynomial, the same in live playback and export, since both run this core. Their errors, measured
// across the ranges used: tanh 1e-4 at most (near full drive), tan 1e-8 relative, 2 ** x 7e-7 relative
// (a thousandth of a cent), sin 6e-8. Values worked out once for a sound stay exact.

// tanh: a [7/6] Pade approximant, held at +-1 past 4.97, where it meets 1 to within 1e-6.
export function fastTanh(x: number): number {
  if (x >= 4.97) return 1;
  if (x <= -4.97) return -1;
  const x2 = x * x;
  return x * (135135 + x2 * (17325 + x2 * (378 + x2))) / (135135 + x2 * (62370 + x2 * (3150 + 28 * x2)));
}

// tan for 0 to 0.8 (a [5/4] Pade approximant); beyond that the exact one.
export function fastTan(x: number): number {
  if (x > 0.8 || x < -0.8) return Math.tan(x);
  const x2 = x * x;
  return x * (945 + x2 * (-105 + x2)) / (945 + x2 * (-420 + 15 * x2));
}

// 2 ** x: a polynomial for the fraction, times an exact power of two from a table.
const POWERS_OF_TWO = Float64Array.from({ length: 129 }, (_, index) => 2 ** (index - 64));
export function fastExp2(x: number): number {
  const whole = Math.floor(x);
  if (!(whole >= -64 && whole <= 63)) return 2 ** x;
  const f = x - whole;
  return (1 + f * (0.6931471805599453 + f * (0.2402265069591007 + f * (0.0555041086648216 + f * (0.009618129107628477
    + f * (0.0013333558146428443 + f * (0.00015403530393381606 + f * 0.000015252733804059841))))))) * POWERS_OF_TWO[whole + 64];
}

// sin(2 pi t), with t in turns: folded into a quarter turn, then an odd polynomial.
export function fastSinTurns(t: number): number {
  let r = t - Math.round(t);
  if (r > 0.25) r = 0.5 - r;
  else if (r < -0.25) r = -0.5 - r;
  const x = r * 6.283185307179586, x2 = x * x;
  return x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880 + x2 * (-1 / 39916800))))));
}

export function polyBlep(phase: number, step: number): number {
  if (phase < step) {
    const t = phase / step;
    return t + t - t * t - 1;
  }
  if (phase > 1 - step) {
    const t = (phase - 1) / step;
    return t * t + t + t + 1;
  }
  return 0;
}

export const sawtooth = (phase: number, step: number): number => 2 * phase - 1 - polyBlep(phase, step);

// Band-limited saw and pulse; phase is 0..1 and step is the per-sample phase increment.
export function oscillator(type: string, phase: number, step: number, pulseWidth = 0.5): number {
  if (type === 'sawtooth') return sawtooth(phase, step);
  if (type === 'square') {
    const falling = phase - pulseWidth;
    return (phase < pulseWidth ? 1 : -1) + polyBlep(phase, step) - polyBlep(falling < 0 ? falling + 1 : falling, step);
  }
  if (type === 'triangle') return 1 - 4 * Math.abs(phase - 0.5);
  return fastSinTurns(phase);
}

export function lfoShape(type: string, phase: number): number {
  if (type === 'square') return phase < 0.5 ? 1 : -1;
  if (type === 'sawtooth') return 2 * phase - 1;
  if (type === 'triangle') return 1 - 4 * Math.abs(phase - 0.5);
  return fastSinTurns(phase);
}

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// A note's name ("C4", "F#3", "Bb2") as a MIDI key, 0 to 127, or null.
export function noteNumber(note: unknown): number | null {
  if (typeof note !== 'string') return null;
  const match = /^([A-G])([#b]?)(-?\d+)$/.exec(note);
  if (!match) return null;
  const midi = (Number(match[3]) + 1) * 12 + SEMITONES[match[1]] + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0);
  return midi >= 0 && midi <= 127 ? midi : null;
}

export function noteFrequency(note: unknown): number | null {
  const midi = noteNumber(note);
  return midi === null ? null : 440 * 2 ** ((midi - 69) / 12);
}

// Seeded noise, so the same arrangement always renders the same audio.
export class Noise {
  private state: number;
  constructor(seed = 0x2545f491) { this.state = (seed >>> 0) || 1; }
  next(): number {
    let x = this.state;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    this.state = x;
    return x / 2147483648 - 1;
  }
}

// Per-sample coefficient for a one-pole approach that covers `ratio` of the distance in `seconds`.
export function approachCoefficient(seconds: number, sampleRate: number, timeConstants: number): number {
  return 1 - Math.exp(-timeConstants / (Math.max(0.0005, seconds) * sampleRate));
}

export function svfCoefficient(cutoff: number, sampleRate: number): number {
  return fastTan(Math.PI * finiteClamp(cutoff, 16, sampleRate * 0.45, 1000) / sampleRate);
}

// Zero-delay-feedback state-variable filter: stable under fast cutoff modulation and high resonance.
export class Svf {
  private ic1 = 0;
  private ic2 = 0;
  lp = 0;
  bp = 0;
  hp = 0;

  reset(): void { this.ic1 = this.ic2 = this.lp = this.bp = this.hp = 0; }

  // A run of samples, one after another, with the output `type` names. `g` and `k` are as for `tick`, one for every
  // `1 << spread` samples, or with `steady` the first of them for all. What `tick` would give, number for number.
  run(input: Float64Array, out: Float64Array, length: number, g: Float64Array, k: Float64Array, spread: number, steady: boolean, type: string): void {
    let ic1 = this.ic1, ic2 = this.ic2, lp = this.lp, bp = this.bp, hp = this.hp;
    let damping = k[0], a1 = 1 / (1 + g[0] * (g[0] + damping)), a2 = g[0] * a1, a3 = g[0] * a2;
    const mode = type === 'highpass' ? 1 : type === 'bandpass' ? 2 : type === 'notch' ? 3 : type === 'allpass' ? 4 : 0;
    for (let i = 0; i < length; i++) {
      if (!steady) { const at = i >> spread, now = g[at]; damping = k[at]; a1 = 1 / (1 + now * (now + damping)); a2 = now * a1; a3 = now * a2; }
      const x = input[i], v3 = x - ic2;
      bp = a1 * ic1 + a2 * v3;
      lp = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * bp - ic1;
      ic2 = 2 * lp - ic2;
      if (mode === 0) { out[i] = lp; continue; }
      hp = x - damping * bp - lp;
      out[i] = mode === 1 ? hp : mode === 2 ? bp * damping : mode === 3 ? x - damping * bp : x - 2 * damping * bp;
    }
    if (Number.isFinite(ic1) && Number.isFinite(ic2)) { this.ic1 = ic1; this.ic2 = ic2; this.lp = lp; this.bp = bp; this.hp = hp; return; }
    // It ran away: the same again a sample at a time, which starts afresh at the sample where it did.
    for (let i = 0; i < length; i++) { const at = steady ? 0 : i >> spread; this.tick(input[i], g[at], k[at]); out[i] = this.output(type, input[i], k[at]); }
  }

  // g comes from svfCoefficient, k is 1/Q.
  tick(input: number, g: number, k: number): void {
    const a1 = 1 / (1 + g * (g + k));
    const a2 = g * a1;
    const v3 = input - this.ic2;
    const v1 = a1 * this.ic1 + a2 * v3;
    const v2 = this.ic2 + a2 * this.ic1 + g * a2 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    if (!Number.isFinite(this.ic1) || !Number.isFinite(this.ic2)) { this.reset(); return; }
    this.lp = v2;
    this.bp = v1;
    this.hp = input - k * v1 - v2;
  }

  output(type: string, input: number, k: number): number {
    if (type === 'highpass') return this.hp;
    if (type === 'bandpass') return this.bp * k;
    if (type === 'notch') return input - k * this.bp;
    if (type === 'allpass') return input - 2 * k * this.bp;
    return this.lp;
  }
}

// A four-pole ladder low-pass: four one-pole stages in a row with the last fed back to the first,
// solved without a delay in the loop so it stays in tune and stable while the cutoff moves. The
// feedback is the resonance. It is what gives a ladder its two marks: the peak takes level out of
// everything under it, so the bass thins as resonance comes up, and at full feedback it rings by
// itself. The input stage saturates, which keeps that ringing bounded and rounds a hot signal.
const LADDER_MAKEUP = 0.75;
const LADDER_BEND = 0.35;

export class Ladder {
  private s1 = 0;
  private s2 = 0;
  private s3 = 0;
  private s4 = 0;

  reset(): void { this.s1 = this.s2 = this.s3 = this.s4 = 0; }

  // A run of samples, with a `g` and a feedback for every `1 << spread` of them, or with `steady` the first for all.
  run(input: Float64Array, out: Float64Array, length: number, g: Float64Array, feedbacks: Float64Array, spread: number, steady: boolean): void {
    let s1 = this.s1, s2 = this.s2, s3 = this.s3, s4 = this.s4;
    let feedback = feedbacks[0], G = g[0] / (1 + g[0]), G2 = G * G;
    for (let i = 0; i < length; i++) {
      if (!steady) { const at = i >> spread; feedback = feedbacks[at]; G = g[at] / (1 + g[at]); G2 = G * G; }
      const held = (1 - G) * (G2 * G * s1 + G2 * s2 + G * s3 + s4);
      const u = fastTanh((input[i] * (1 + LADDER_MAKEUP * feedback) - feedback * held) / (1 + feedback * G2 * G2) * LADDER_BEND) / LADDER_BEND;
      let v = (u - s1) * G; const y1 = v + s1; s1 = y1 + v;
      v = (y1 - s2) * G; const y2 = v + s2; s2 = y2 + v;
      v = (y2 - s3) * G; const y3 = v + s3; s3 = y3 + v;
      v = (y3 - s4) * G; const y4 = v + s4; s4 = y4 + v;
      out[i] = y4;
    }
    if (Number.isFinite(s1 + s2 + s3 + s4)) { this.s1 = s1; this.s2 = s2; this.s3 = s3; this.s4 = s4; return; }
    for (let i = 0; i < length; i++) { const at = steady ? 0 : i >> spread; out[i] = this.tick(input[i], g[at], feedbacks[at]); }
  }

  // g comes from svfCoefficient; feedback is 0 (no resonance) to 4 (rings by itself).
  tick(input: number, g: number, feedback: number): number {
    const G = g / (1 + g), G2 = G * G;
    // What the four stages would put out with no input, from what they hold now.
    const held = (1 - G) * (G2 * G * this.s1 + G2 * this.s2 + G * this.s3 + this.s4);
    // Three quarters of the level the feedback takes away is given back: a resonant sound is a little thinner in
    // the bass, as a ladder's is, without going faint. A real ladder loses far more; a lane's level stops at 200%,
    // and a sound that quiet could not be brought back up.
    // The input stage bends only what is well over a full-level signal, so the peak can stand several times
    // over the sound it is in before it is held back. Bending at full level would flatten the resonance away.
    const u = fastTanh((input * (1 + LADDER_MAKEUP * feedback) - feedback * held) / (1 + feedback * G2 * G2) * LADDER_BEND) / LADDER_BEND;
    let v = (u - this.s1) * G; const y1 = v + this.s1; this.s1 = y1 + v;
    v = (y1 - this.s2) * G; const y2 = v + this.s2; this.s2 = y2 + v;
    v = (y2 - this.s3) * G; const y3 = v + this.s3; this.s3 = y3 + v;
    v = (y3 - this.s4) * G; const y4 = v + this.s4; this.s4 = y4 + v;
    if (!Number.isFinite(this.s1 + this.s2 + this.s3 + this.s4)) { this.reset(); return 0; }
    return y4;
  }
}

// The ladder's feedback for a resonance set as a Q, the way the other filter takes it. A ladder's
// peak stands (1 + k) / (4 - k) times over its passband for a feedback of k, and that is set
// equal to the Q, so the same setting gives much the same peak on either filter: none at a
// quarter, most of the way to ringing by ten, never quite all the way.
export function ladderFeedback(q: number): number {
  const wanted = Math.max(q, 0.1);
  return finiteClamp((4 * wanted - 1) / (wanted + 1), 0, 3.95, 0);
}

export type EnvelopeStage = 'off' | 'attack' | 'decay' | 'sustain' | 'release';

// Exponential ADSR: segments approach their target the way an analog envelope does.
export class Adsr {
  level = 0;
  stage: EnvelopeStage = 'off';

  gateOn(): void { this.stage = 'attack'; }
  gateOff(): void { if (this.stage !== 'off') this.stage = 'release'; }
  reset(): void { this.level = 0; this.stage = 'off'; }

  // The levels from sample `from` up to `to`. Returns the sample it fell silent on, or `to`.
  run(out: Float64Array, from: number, to: number, attack: number, decay: number, sustain: number, release: number): number {
    let level = this.level, i = from;
    while (i < to) {
      if (this.stage === 'attack') {
        while (i < to) {
          level += (1.3 - level) * attack;
          if (level >= 1) { level = 1; this.stage = 'decay'; out[i++] = level; break; }
          out[i++] = level;
        }
      } else if (this.stage === 'decay') {
        while (i < to) {
          level += (sustain - level) * decay;
          out[i++] = level;
          if (Math.abs(level - sustain) < 0.0005) { this.stage = 'sustain'; break; }
        }
      } else if (this.stage === 'sustain') {
        while (i < to) {
          const next = level + (sustain - level) * decay;
          if (next === level) { out.fill(level, i, to); i = to; break; }
          level = next;
          out[i++] = level;
        }
      } else if (this.stage === 'release') {
        while (i < to) {
          level -= level * release;
          if (level < 0.001) { this.level = 0; this.stage = 'off'; return i; }
          out[i++] = level;
        }
      } else break;
    }
    this.level = level;
    return i;
  }

  tick(attack: number, decay: number, sustain: number, release: number): number {
    if (this.stage === 'attack') {
      this.level += (1.3 - this.level) * attack;
      if (this.level >= 1) { this.level = 1; this.stage = 'decay'; }
    } else if (this.stage === 'decay') {
      this.level += (sustain - this.level) * decay;
      if (Math.abs(this.level - sustain) < 0.0005) this.stage = 'sustain';
    } else if (this.stage === 'sustain') {
      this.level += (sustain - this.level) * decay;
    } else if (this.stage === 'release') {
      this.level -= this.level * release;
      if (this.level < 0.001) { this.level = 0; this.stage = 'off'; }
    }
    return this.level;
  }
}

// A low-pass that keeps the lower half of what a recording can hold: a windowed sinc, its taps
// adding up to one. Used only by `halve`.
const HALF_BAND = (() => {
  const taps = new Float64Array(63), middle = (taps.length - 1) / 2;
  let sum = 0;
  for (let index = 0; index < taps.length; index += 1) {
    const x = index - middle, phase = 2 * Math.PI * index / (taps.length - 1);
    const sinc = x === 0 ? 0.42 : Math.sin(2 * Math.PI * 0.21 * x) / (Math.PI * x);
    taps[index] = sinc * (0.42 - 0.5 * Math.cos(phase) + 0.08 * Math.cos(2 * phase));
    sum += taps[index];
  }
  return taps.map(tap => tap / sum);
})();

// A recording at half its rate: everything above a quarter of the old rate is taken out first, so
// nothing folds back, then every second sample is kept. Read at half the position, it is the same
// sound with its top octave gone.
export function halve(data: Float32Array): Float32Array {
  const out = new Float32Array(Math.ceil(data.length / 2)), middle = (HALF_BAND.length - 1) / 2, last = data.length - 1;
  for (let index = 0; index < out.length; index += 1) {
    const centre = index * 2;
    let sum = 0;
    for (let tap = 0; tap < HALF_BAND.length; tap += 1) {
      const at = centre + tap - middle;
      sum += HALF_BAND[tap] * data[at < 0 ? 0 : at > last ? last : at];
    }
    out[index] = sum;
  }
  return out;
}
