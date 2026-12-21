import { fastTanh, svfCoefficient } from '../dsp';

// A lane's vocoder: the lane's own oscillators, filter and envelopes make the sound (the carrier), and a recording
// of speech gives it its words. Both are split into the same bands, and how loud each band of the speech is, from
// moment to moment, is how loud that band of the lane is let through. Live playback and export both run it inside
// SynthCore, between its voices and its inserts.

// How a note takes the words. 'phrase': every note says it all from the start. 'word': each note says the next
// word. 'run': the words carry on under the notes, and start again with the first note after they have ended.
export type VocodeMode = 'off' | 'phrase' | 'word' | 'run';
export const VOCODE_MODES: VocodeMode[] = ['off', 'phrase', 'word', 'run'];

const BANDS = 22, LOWEST = 140, HIGHEST = 8000, DAMPING = 1 / 3.5;
// Notes this close together are one chord, however it is strummed, and take the words once.
const ONE_STRIKE = 0.08;
// Silence this long between two sounds is a gap between words. The stops inside a word (the k of "backpack") are
// shorter; `GAP_SECONDS` in ui/src/services/speech.ts puts more than this between the words it speaks.
const WORD_GAP = 0.08, SILENCE = 0.004;
const ATTACK = 0.003, RELEASE = 0.018;
// Speech is quiet in each band, so what comes through is brought back up to about the lane's own level.
const MAKEUP = 25;
// Sounds with no pitch (s, t, f) are above what most notes reach, so a little of the speech's own top is let through.
const HISS_FROM = 5000, HISS = 2.2;

// Where each word starts and ends, in the recording's own frames.
export function findWords(data: Float32Array, rate: number): Array<[from: number, to: number]> {
  const words: Array<[number, number]> = [], gap = WORD_GAP * rate;
  let from = -1, last = -1;
  for (let i = 0; i < data.length; i++) {
    if (Math.abs(data[i]) < SILENCE) continue;
    if (from >= 0 && i - last > gap) { words.push([from, last + 1]); from = i; }
    if (from < 0) from = i;
    last = i;
  }
  if (from >= 0) words.push([from, last + 1]);
  return words;
}

// One two-pole band-pass's memory for every band.
class Poles { readonly a = new Float64Array(BANDS); readonly b = new Float64Array(BANDS); }

export class Vocoder {
  private data: Float32Array | null = null;
  private rate = 0;
  private words: Array<[number, number]> = [];
  private word = 0;
  private position = 0;
  private end = 0;
  private sinceStrike = Infinity;
  private still = Infinity;
  private presence = 0;
  private hissA = 0;
  private hissB = 0;
  private readonly g = new Float64Array(BANDS);
  private readonly weight = new Float64Array(BANDS);
  private readonly levels = new Float64Array(BANDS);
  private readonly speech = [new Poles(), new Poles()];
  private readonly left = [new Poles(), new Poles()];
  private readonly right = [new Poles(), new Poles()];
  private modulator = new Float64Array(0);
  private outLeft = new Float64Array(0);
  private outRight = new Float64Array(0);
  private readonly attack: number;
  private readonly release: number;
  private readonly hissG: number;

  constructor(private readonly sampleRate: number) {
    const top = Math.min(HIGHEST, sampleRate * 0.4);
    for (let band = 0; band < BANDS; band++) {
      const centre = LOWEST * (top / LOWEST) ** (band / (BANDS - 1));
      this.g[band] = svfCoefficient(centre, sampleRate);
      // A saw is quieter the higher the band; this evens it, so the speech alone shapes what is heard.
      this.weight[band] = Math.sqrt(centre / 700) * DAMPING ** 4 * MAKEUP;
    }
    this.hissG = svfCoefficient(Math.min(HISS_FROM, sampleRate * 0.4), sampleRate);
    this.attack = 1 - Math.exp(-1 / (ATTACK * sampleRate));
    this.release = 1 - Math.exp(-1 / (RELEASE * sampleRate));
  }

  setSpeech(data: Float32Array | null, rate: number): void {
    if (data === this.data) return;
    this.data = data;
    this.rate = rate;
    this.words = data ? findWords(data, rate) : [];
    this.rewind();
  }

  // Back to the first word, as when the music stops.
  rewind(): void {
    this.word = 0;
    this.position = this.end = 0;
    this.sinceStrike = Infinity;
  }

  // A note begins.
  strike(mode: string): void {
    const chord = this.sinceStrike < ONE_STRIKE * this.sampleRate;
    if (!chord) this.sinceStrike = 0;
    if (!this.data || chord) return;
    if (mode === 'word' && this.words.length) {
      [this.position, this.end] = this.words[this.word];
      this.word = (this.word + 1) % this.words.length;
    } else if (mode === 'phrase' || this.position >= this.end) {
      this.position = 0;
      this.end = this.data.length;
    }
  }

  // The lane's sound in `left` and `right`, from `from` on, becomes the words said with it.
  process(left: Float32Array, right: Float32Array, from: number, length: number): void {
    this.sinceStrike += length;
    if (this.modulator.length < length) {
      this.modulator = new Float64Array(length); this.outLeft = new Float64Array(length); this.outRight = new Float64Array(length);
    }
    const { modulator, outLeft, outRight, data } = this, advance = this.rate / this.sampleRate;
    let sounding = false;
    for (let i = 0; i < length; i++) {
      const at = Math.floor(this.position);
      modulator[i] = 0;
      if (data && this.position < this.end) {
        const here = data[at] ?? 0, next = at + 1 < this.end ? data[at + 1] ?? 0 : 0;
        modulator[i] = here + (next - here) * (this.position - at);
        this.position += advance;
      }
      if (left[from + i] !== 0 || right[from + i] !== 0) sounding = true;
    }
    this.still = sounding ? 0 : this.still + length;
    // With no note for long enough that every band has rung out there is nothing to make.
    if (this.still > 0.25 * this.sampleRate) { left.fill(0, from, from + length); right.fill(0, from, from + length); this.clear(); return; }

    outLeft.fill(0, 0, length);
    outRight.fill(0, 0, length);
    const k = DAMPING;
    for (let band = 0; band < BANDS; band++) {
      const g = this.g[band], a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2, weight = this.weight[band];
      const [m1, m2] = this.speech, [l1, l2] = this.left, [r1, r2] = this.right;
      let level = this.levels[band];
      let ma = m1.a[band], mb = m1.b[band], mc = m2.a[band], md = m2.b[band];
      let la = l1.a[band], lb = l1.b[band], lc = l2.a[band], ld = l2.b[band];
      let ra = r1.a[band], rb = r1.b[band], rc = r2.a[band], rd = r2.b[band];
      for (let i = 0; i < length; i++) {
        let v3 = modulator[i] - mb, v1 = a1 * ma + a2 * v3, v2 = mb + a2 * ma + a3 * v3;
        ma = 2 * v1 - ma; mb = 2 * v2 - mb;
        v3 = v1 - md; v1 = a1 * mc + a2 * v3; v2 = md + a2 * mc + a3 * v3;
        mc = 2 * v1 - mc; md = 2 * v2 - md;
        const loud = v1 < 0 ? -v1 : v1;
        level += (loud - level) * (loud > level ? this.attack : this.release);

        v3 = left[from + i] - lb; v1 = a1 * la + a2 * v3; v2 = lb + a2 * la + a3 * v3;
        la = 2 * v1 - la; lb = 2 * v2 - lb;
        v3 = v1 - ld; v1 = a1 * lc + a2 * v3; v2 = ld + a2 * lc + a3 * v3;
        lc = 2 * v1 - lc; ld = 2 * v2 - ld;
        outLeft[i] += v1 * level * weight;

        v3 = right[from + i] - rb; v1 = a1 * ra + a2 * v3; v2 = rb + a2 * ra + a3 * v3;
        ra = 2 * v1 - ra; rb = 2 * v2 - rb;
        v3 = v1 - rd; v1 = a1 * rc + a2 * v3; v2 = rd + a2 * rc + a3 * v3;
        rc = 2 * v1 - rc; rd = 2 * v2 - rd;
        outRight[i] += v1 * level * weight;
      }
      this.levels[band] = level;
      m1.a[band] = ma; m1.b[band] = mb; m2.a[band] = mc; m2.b[band] = md;
      l1.a[band] = la; l1.b[band] = lb; l2.a[band] = lc; l2.b[band] = ld;
      r1.a[band] = ra; r1.b[band] = rb; r2.a[band] = rc; r2.b[band] = rd;
    }

    const g = this.hissG, a1 = 1 / (1 + g * (g + Math.SQRT2)), a2 = g * a1, a3 = g * a2;
    for (let i = 0; i < length; i++) {
      const v3 = modulator[i] - this.hissB, v1 = a1 * this.hissA + a2 * v3, v2 = this.hissB + a2 * this.hissA + a3 * v3;
      this.hissA = 2 * v1 - this.hissA; this.hissB = 2 * v2 - this.hissB;
      const l = left[from + i], r = right[from + i], loudL = Math.abs(l), loudR = Math.abs(r);
      // The hiss is as loud as the notes are, and on the side they are on.
      this.presence += (loudL + loudR - this.presence) * this.release * 0.5;
      const hiss = (modulator[i] - Math.SQRT2 * v1 - v2) * HISS * this.presence;
      const a = fastTanh(outLeft[i] + hiss), b = fastTanh(outRight[i] + hiss);
      left[from + i] = Number.isFinite(a) ? a : 0;
      right[from + i] = Number.isFinite(b) ? b : 0;
    }
    if (!Number.isFinite(outLeft[length - 1] + outRight[length - 1])) this.clear();
  }

  private clear(): void {
    if (this.presence === 0 && this.levels[0] === 0) return;
    for (const poles of [...this.speech, ...this.left, ...this.right]) { poles.a.fill(0); poles.b.fill(0); }
    this.levels.fill(0);
    this.presence = this.hissA = this.hissB = 0;
  }
}
