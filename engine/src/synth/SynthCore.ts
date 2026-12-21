import { Adsr, Ladder, Noise, Svf, approachCoefficient, wrap, finiteClamp as clamp, fastExp2, fastTanh, halve, ladderFeedback, noteFrequency, svfCoefficient } from '../dsp';
import { InsertChain } from './inserts';
import { Vocoder } from './vocoder';
import { CHUNK, MAX_STEP, MIN_STEP, Track, addJoined, addOperators, addOscillator, buffer, readCycles, shape, turn } from './stages';
import { VoiceParams, createDefaultSynthParameters, toVoiceParams } from './voiceParams';

type ParamUpdate = Partial<Record<keyof VoiceParams, unknown>>;

export interface NoteOnMessage {
  note: string;
  velocity?: number;
  id?: number;
  // seconds the gate stays open; omitted means held until noteOff
  duration?: number;
  // absolute start in seconds on the core's clock; omitted or past means now
  time?: number;
}

// A recording for the sample engine to play: one channel, at its own rate.
export interface SynthSample {
  data: Float32Array;
  rate: number;
  // The note the recording sounds at. Absent, the sound's own root setting says.
  root?: number;
  // More recordings of the same instrument at other notes. A note plays the one whose root is nearest,
  // among those whose key range holds it when any does.
  zones?: Array<SampleZone>;
  // A SoundFont's recordings bring their own loop, in frames, and the keys each is for. Absent, as in
  // every recording from before, the sound's own loop points say and every recording is for any key.
  loopStart?: number;
  loopEnd?: number;
  keyLow?: number;
  keyHigh?: number;
  // Set when `data` is not a recording but single cycles end to end, each this many samples long.
  // It is then played as an oscillator, and stepped through from one cycle to the next.
  frame?: number;
}

export interface SampleZone { data: Float32Array; rate: number; root: number; loopStart?: number; loopEnd?: number; keyLow?: number; keyHigh?: number }

interface Voice {
  active: boolean;
  note: string;
  id: number | undefined;
  frequency: number;
  targetFrequency: number;
  velocity: number;
  keyOctaves: number;
  // one phase per unison copy; a single voice only uses the first
  phase1: Float64Array;
  phase2: Float64Array;
  phaseSub: Float64Array;
  fmPhase: Float64Array;
  fmFeedback: number;
  fmEnv: number;
  lfoPhase: [number, number];
  amp: Adsr;
  filterEnv: Adsr;
  filter: Svf;
  filter2: Svf;
  ladder: Ladder;
  highpass: Svf;
  previousInput: number;
  last: number;
  transition: number;
  transitionSamples: number;
  age: number;
  // samples until the note is let go
  remaining: number;
  releaseOverride: number;
  // The value the random source is holding for this note, and where the LFO that steps it was last.
  random: number;
  randomPhase: number;
  // This chunk: the two envelopes, how many samples it sounds for, and the sample it was let go on.
  ampLevels: Float64Array;
  filterLevels: Float64Array;
  sounds: number;
  letGo: number;
  // What the noise and the random source give it, drawn for every voice in turn, sample by sample.
  hiss: Float64Array;
  randoms: Float64Array;
  draftPhase: number;
  // whether the filter's envelope stayed where it was for the whole of it
  filterSteady: boolean;
  // Which layer of a layered sound this voice is playing: 0, or 1 for the second.
  layer: number;
  // How far into the sample this voice has played, in the sample's own frames; for a table of
  // cycles, which cycle it has reached.
  samplePosition: number;
  // The recording chosen for this note out of an instrument's several, and its frames per cycle of
  // the note. Null for a sample with one recording and no root of its own, which is read as it is set.
  sampleData: Float32Array | null;
  sampleScale: number;
  // The loop of the recording this note plays, in its frames, when the recording has one of its own.
  sampleLoopFrames: [number, number] | null;
  // Which copy of the recording this voice reads: 0 is the recording, 1 one with its top octave
  // taken out, and so on. -1 until the note's first sample has chosen.
  sampleLevel: number;
}

const VOICE_LEVEL = 0.18;
const MIDDLE_C = 261.6256;
const MAX_UNISON = 7;
// The second stage of the 24 dB filter is not resonant; the first stage supplies the peak.
const SECOND_STAGE = buffer().fill(Math.SQRT2);
// The MS-20's filter. Its resonance is held back more the bigger its peak has grown, as the clipping in
// the instrument's feedback does: with the peak down it is the clean two-pole, and pushed, the peak stops
// growing and flattens, which is the distortion it is known for. This is how fast the holding back comes on.
const MS20_HOLD = 0.1;
const MOD_SOURCES = ['lfo1', 'lfo2', 'ampEnv', 'filterEnv', 'velocity', 'key', 'random', 'modWheel', 'pressure'];
const MOD_DESTINATIONS = ['pitch', 'osc2Pitch', 'filter', 'amp', 'pulseWidth', 'pan', 'fmIndex'];
const MOD_ROUTES = 8;
const BEND_SEMITONES = 2;
// How long a note's end takes, in seconds, when it is cut short to save work: long enough not to click.
const TAIL_FADE = 0.06;

// The one synth voice implementation. The AudioWorklet runs it block by block for live
// playback and the WAV exporter runs it offline, so both produce the same audio.
export class SynthCore {
  readonly voices: Voice[];
  frame = 0;
  private params: VoiceParams = toVoiceParams(createDefaultSynthParameters());
  private smoothed = { gain: 1, pan: 0, spread: 0, detune: 0, filterFreq: 20000, filterQ: 1, pulseWidth: 0.5 };
  private derived = {
    attack: 0, decay: 0, sustain: 0.7, release: 0,
    filterAttack: 0, filterDecay: 0, filterSustain: 0.2, filterRelease: 0,
    layerAttack: 0, layerRatio: 1, layerFirst: 1, layerSecond: 1,
    glide: 1, glideStep: 0, osc2Ratio: 1, mixScale: 1, fmDecay: 0, driveGain: 1, driveMakeup: 1,
    unisonCount: 1, unisonRatios: new Float64Array(MAX_UNISON).fill(1), unisonLevels: new Float64Array(MAX_UNISON).fill(1), twoStage: false,
  };
  private pending: Array<NoteOnMessage & { frame: number }> = [];
  // Changes that have a time of their own, soonest first: a pattern's automation, and a scene's
  // own sound and recording (`keep`), which are made at once rather than forgotten when the rest are.
  private scheduled: Array<{ frame: number; update?: ParamUpdate; sample?: SynthSample | null; keep?: boolean }> = [];
  private globalLfoPhase: [number, number] = [0, 0];
  private inserts: InsertChain;
  // Made when a lane first speaks (`vocoding`), so any other lane is what it was.
  private vocoder: Vocoder | null = null;
  private noise = new Noise();
  // The random source has a sequence of its own, so routing it never changes what the noise oscillator plays.
  private chance = new Noise(0x9e3779b9);
  private routeSource = new Int8Array(MOD_ROUTES);
  private routeDestination = new Int8Array(MOD_ROUTES);
  private routeDepth = new Float64Array(MOD_ROUTES);
  private routeCount = 0;
  // Live playing gestures from a controller, not part of the sound: the wheel (0 to 1) and the bend (-1 to 1, a BEND_SEMITONES range each way). Each moves to its target over a few milliseconds.
  private bendTarget = 0;
  private bend = 0;
  private wheelTarget = 0;
  private wheel = 0;
  // A controller's aftertouch (0 to 1), how hard the keys are pressed once down: a route source like the wheel.
  private pressureTarget = 0;
  private pressure = 0;
  private sample: SynthSample | null = null;
  // Each recording's copies at half, a quarter and an eighth of its rate, for notes played two,
  // four and eight times faster than it was recorded: read as it is, a recording played that
  // fast holds more than the output can, and the rest comes back as tones that were never in it.
  private sampleCopies = new WeakMap<Float32Array, Float32Array[]>();
  private age = 0;
  private tailLimit = Infinity;
  private lastFrequency = 440;
  // Working room, kept so that nothing is made while the sound is.
  private readonly controls = { gain: new Track(), pan: new Track(), spread: new Track(), detune: new Track(), filterFreq: new Track(), filterQ: new Track(), pulseWidth: new Track(), bend: new Track(), wheel: new Track(), pressure: new Track() };
  private readonly globalPhases = [buffer(), buffer()];
  private readonly globalSwings = [buffer(), buffer()];
  private readonly ownPhases = [buffer(), buffer()];
  private readonly ownSwings = [buffer(), buffer()];
  // What the LFOs and the routes add up to for the voice being made.
  private readonly moves = { pitch: buffer(), filter: buffer(), routedFilter: buffer(), amp: buffer(), pulse: buffer(), osc2: buffer(), pan: buffer(), fm: buffer() };
  private readonly steps = new Track();
  private readonly widths = buffer();
  private readonly coefficients = new Track();
  private readonly dampings = new Track();
  private readonly source = buffer();
  private readonly doubled = buffer(CHUNK * 2);
  private readonly filtered = buffer(CHUNK * 2);
  private readonly mixLeft = buffer();
  private readonly mixRight = buffer();
  private plan: Plan | null = null;
  private readonly smoothing: number;
  private readonly tailFade: number;
  private readonly transitionLength: number;

  constructor(readonly sampleRate: number, voiceCount = 8) {
    this.smoothing = approachCoefficient(0.01, sampleRate, 1);
    this.tailFade = approachCoefficient(TAIL_FADE, sampleRate, 6.9);
    this.inserts = new InsertChain(sampleRate);
    this.transitionLength = Math.ceil(sampleRate * 0.005);
    this.voices = Array.from({ length: voiceCount }, () => ({
      active: false, note: '', id: undefined, frequency: 440, targetFrequency: 440, velocity: 0, keyOctaves: 0,
      phase1: new Float64Array(MAX_UNISON), phase2: new Float64Array(MAX_UNISON), phaseSub: buffer(1),
      fmPhase: buffer(4), fmFeedback: 0, fmEnv: 0, lfoPhase: [0, 0],
      amp: new Adsr(), filterEnv: new Adsr(), filter: new Svf(), filter2: new Svf(), ladder: new Ladder(), highpass: new Svf(), previousInput: 0,
      ampLevels: buffer(), filterLevels: buffer(), sounds: 0, letGo: 0, hiss: buffer(), randoms: buffer(), draftPhase: 0, filterSteady: false, last: 0, transition: 0, transitionSamples: 0, age: 0, remaining: Infinity, releaseOverride: 0,
      random: 0, randomPhase: 0, layer: 0, samplePosition: 0, sampleData: null, sampleScale: 0, sampleLoopFrames: null, sampleLevel: -1,
    }));
    this.refreshDerived();
    Object.assign(this.smoothed, {
      gain: this.params.gain, filterFreq: this.params.filterFreq, filterQ: this.params.filterQ,
    });
  }

  // Gives the sample engine its recording, or with null takes it away. A lane set to the sample
  // engine with no recording plays its oscillators.
  // With a time that has not come yet it waits for it, as a timed change of the sound does.
  setSample(sample: SynthSample | null, time?: number): void {
    if (this.later(time, { sample, keep: true })) return;
    this.sample = sample && sample.data.length > 1 && sample.rate > 0 ? sample : null;
    this.plan = null;
    this.vocoder?.setSpeech(this.sample && !this.sample.frame ? this.sample.data : null, this.sample?.rate ?? 0);
    if (this.sample && !this.sample.frame) {
      for (const data of [this.sample.data, ...(this.sample.zones ?? []).map(zone => zone.data)]) {
        if (this.sampleCopies.has(data)) continue;
        const copies: Float32Array[] = [];
        for (let from = data; copies.length < 3 && from.length > 128;) copies.push(from = halve(from));
        this.sampleCopies.set(data, copies);
      }
    }
    for (const voice of this.voices) voice.sampleData = null;
    if (this.params.engine !== 'sample') return;
    for (const voice of this.voices) {
      voice.samplePosition = 0;
      voice.transition = voice.last;
      voice.transitionSamples = this.transitionLength;
    }
  }

  // With a time (seconds on the core's clock) that has not come yet, the change waits for it and
  // is made on that sample; without one, or with one that has passed, it is made now.
  // `keep`: a change that is made at once, not forgotten, if the waiting changes are cleared.
  setParams(update: ParamUpdate | null | undefined, time?: number, keep = false): void {
    if (!update) return;
    if (this.later(time, { update, ...(keep ? { keep } : {}) })) return;
    const p = this.params as unknown as Record<string, unknown>;
    const signature = () => `${p.oscType}|${p.filterType}|${p.engine}|${p.osc2Type}|${p.filterSlope}|${p.unisonVoices}|${p.filterModel}|${p.layerEnabled}|${p.sampleVocode !== 'off'}`;
    const before = signature();
    for (const [key, value] of Object.entries(update)) {
      if (!(key in p)) continue;
      const current = p[key];
      if (typeof current === 'number') {
        if (typeof value === 'number' && Number.isFinite(value)) p[key] = value;
      } else if (typeof current === 'boolean') {
        if (typeof value === 'boolean') p[key] = value;
      } else if (typeof value === 'string') p[key] = value;
    }
    if (before !== signature()) {
      // Switching waveform, filter mode, unison or engine jumps the signal; crossfade from the last sample.
      for (const voice of this.voices) {
        voice.transition = voice.last;
        voice.transitionSamples = this.transitionLength;
      }
    }
    this.refreshDerived();
  }

  private refreshDerived(): void {
    const p = this.params, d = this.derived, sr = this.sampleRate;
    this.plan = null;
    // The attack aims above 1 so it arrives in the stated time; decay and release settle to 1% and 0.1%.
    d.attack = approachCoefficient(clamp(p.attack, 0.001, 10, 0.01), sr, 1.47);
    d.decay = approachCoefficient(clamp(p.decay, 0.002, 10, 0.2), sr, 4.6);
    d.sustain = clamp(p.sustain, 0, 1, 0.5);
    d.release = approachCoefficient(clamp(p.release, 0.005, 10, 0.3), sr, 6.9);
    // The second layer of a layered sound: a slower way in and its own tuning. The two layers share
    // the level between them, so that at any balance they are together as loud as one.
    d.layerAttack = approachCoefficient(clamp(clamp(p.attack, 0.001, 10, 0.01) + clamp(p.layerAttack, 0, 5, 0), 0.001, 10, 0.01), sr, 1.47);
    d.layerRatio = 2 ** (clamp(p.layerDetune, -50, 50, 0) / 1200);
    const balance = clamp(p.layerMix, 0, 1, 0.5) * Math.PI / 2;
    d.layerFirst = Math.cos(balance);
    d.layerSecond = Math.sin(balance);
    d.filterAttack = approachCoefficient(clamp(p.filterAttack, 0.001, 10, 0.005), sr, 1.47);
    d.filterDecay = approachCoefficient(clamp(p.filterDecay, 0.002, 10, 0.25), sr, 4.6);
    d.filterSustain = clamp(p.filterSustain, 0, 1, 0.2);
    d.filterRelease = approachCoefficient(clamp(p.filterRelease, 0.005, 10, 0.3), sr, 6.9);
    d.glide = p.portamentoEnabled ? approachCoefficient(clamp(p.portamentoGlide, 0.001, 2, 0.05), sr, 1) : 1;
    // A glide at the same speed for any distance moves by this ratio of frequency each sample: an
    // octave in `portamentoGlide` seconds. None for a glide that takes the same time whatever the leap.
    d.glideStep = p.portamentoEnabled && p.portamentoSpeed ? Math.pow(2, 1 / (clamp(p.portamentoGlide, 0.001, 2, 0.05) * sr)) : 0;
    d.osc2Ratio = 2 ** (clamp(p.osc2Semitones, -36, 36, 0) / 12 + clamp(p.osc2Detune, -100, 100, 0) / 1200);
    const osc2 = p.osc2Enabled ? clamp(p.osc2Level, 0, 1) : 0;
    const osc1 = clamp(p.oscLevel, 0, 1, 1), sub = clamp(p.subLevel, 0, 1), noise = clamp(p.noiseLevel, 0, 1);
    const ring = p.osc2Enabled ? clamp(p.ringLevel, 0, 1, 0) : 0;
    d.unisonCount = Math.round(clamp(p.unisonVoices, 1, MAX_UNISON, 1));
    // Copies are spread evenly across plus and minus the detune amount, up to 50 cents each way.
    const spreadCents = clamp(p.unisonDetune, 0, 1) * 50;
    // The copy in the middle, in tune, is always at full level; the ones either side can be turned down.
    const side = clamp(p.unisonMix, 0, 1, 1);
    let copies = 0;
    for (let u = 0; u < MAX_UNISON; u++) {
      const position = d.unisonCount > 1 ? (u / (d.unisonCount - 1)) * 2 - 1 : 0;
      d.unisonRatios[u] = 2 ** (position * spreadCents / 1200);
      d.unisonLevels[u] = position === 0 ? 1 : side;
      if (u < d.unisonCount) copies += d.unisonLevels[u] * d.unisonLevels[u];
    }
    // Sources added together are brought back down to the level of one. With the first oscillator
    // at full level, as it always was, the sum is never under one, so this is what it always was.
    // Turned down with nothing else on, it is simply quieter: nothing is brought back up.
    // With the side copies at full level, as they always were, `copies` is their number.
    const power = copies * (osc1 * osc1 + osc2 * osc2 + ring * ring) + sub * sub + noise * noise;
    d.mixScale = power > 1 ? 1 / Math.sqrt(power) : 1;
    d.twoStage = p.filterSlope >= 24 && (p.filterType === 'lowpass' || p.filterType === 'highpass' || p.filterType === 'bandpass');
    d.fmDecay = approachCoefficient(clamp(p.fmDecay, 0.01, 10, 0.6), sr, 4.6);
    // The routes in use, as numbers the voice loop can switch on.
    const flat = p as unknown as Record<string, unknown>;
    this.routeCount = 0;
    for (let n = 1; n <= MOD_ROUTES; n++) {
      const source = MOD_SOURCES.indexOf(String(flat[`mod${n}Source`]));
      const destination = MOD_DESTINATIONS.indexOf(String(flat[`mod${n}Destination`]));
      const depth = clamp(Number(flat[`mod${n}Depth`]), -1, 1, 0);
      if (source < 0 || destination < 0 || depth === 0) continue;
      this.routeSource[this.routeCount] = source;
      this.routeDestination[this.routeCount] = destination;
      this.routeDepth[this.routeCount++] = depth;
    }
    const drive = clamp(p.filterDrive, 0, 1);
    d.driveGain = 1 + drive * 5;
    d.driveMakeup = 1 / (1 + drive * 1.6);
  }

  // Whether the lane speaks: its recording gives its words to the oscillators in place of being played.
  private get vocoding(): Vocoder | null {
    const p = this.params, { sample } = this;
    if (p.engine !== 'sample' || p.sampleVocode === 'off' || !sample || sample.frame) return null;
    if (!this.vocoder) (this.vocoder = new Vocoder(this.sampleRate)).setSpeech(sample.data, sample.rate);
    return this.vocoder;
  }

  setBend(value: number): void {
    this.bendTarget = clamp(value, -1, 1, 0);
  }

  setWheel(value: number): void {
    this.wheelTarget = clamp(value, 0, 1, 0);
  }

  setPressure(value: number): void {
    this.pressureTarget = clamp(value, 0, 1, 0);
  }

  noteOn(message: NoteOnMessage): void {
    if (Number.isFinite(message.time) && message.time! * this.sampleRate > this.frame) {
      this.pending.push({ ...message, frame: Math.round(message.time! * this.sampleRate) });
      this.pending.sort((a, b) => a.frame - b.frame);
      return;
    }
    this.startNote(message);
  }

  private startNote(message: NoteOnMessage): void {
    const frequency = noteFrequency(message.note);
    const velocity = clamp(message.velocity ?? 1, 0, 1, 1);
    if (!frequency || velocity === 0) return;
    this.vocoding?.strike(this.params.sampleVocode);
    const p = this.params;
    const remaining = Number.isFinite(message.duration)
      ? Math.max(1, Math.round(message.duration! * this.sampleRate)) : Infinity;
    const keyOctaves = Math.log2(frequency / MIDDLE_C);

    // A layered sound plays every note on two voices, one for each layer.
    const layers = p.layerEnabled ? Math.min(2, this.voices.length) : 1;

    if (p.voiceMode === 'mono') {
      for (let i = layers; i < this.voices.length; i++) this.release(this.voices[i]);
      for (let layer = 0; layer < layers; layer++) {
        const voice = this.voices[layer];
        if (voice.active && voice.amp.stage !== 'release') {
          // Legato: move the pitch without retriggering the envelopes. This is what a slide is.
          voice.note = message.note;
          voice.id = message.id;
          voice.targetFrequency = frequency;
          if (!p.portamentoEnabled) voice.frequency = frequency;
          voice.keyOctaves = keyOctaves;
          voice.remaining = remaining;
          this.lastFrequency = frequency;
          continue;
        }
        this.trigger(voice, message, frequency, frequency, velocity, remaining, keyOctaves, layer);
      }
      return;
    }

    // Fingered: a poly lane glides only into a note played while another key is still held.
    const held = !p.portamentoFingered || this.voices.some(v => v.active && v.amp.stage !== 'release');
    const from = p.portamentoEnabled && held ? this.lastFrequency : frequency;
    for (let layer = 0; layer < layers; layer++) {
      let voice = this.voices.find(v => v.active && v.note === message.note && (layers === 1 || v.layer === layer))
        || this.voices.find(v => !v.active);
      if (!voice) voice = this.voices.reduce((oldest, v) => v.age < oldest.age ? v : oldest);
      this.trigger(voice, message, frequency, from, velocity, remaining, keyOctaves, layer);
    }
  }

  private trigger(voice: Voice, message: NoteOnMessage, frequency: number, startFrequency: number, velocity: number, remaining: number, keyOctaves: number, layer: number): void {
    if (!voice.active) {
      // Unison copies start out of phase with each other, or the note would open with a spike.
      for (let u = 0; u < MAX_UNISON; u++) {
        voice.phase1[u] = (u * 0.37) % 1;
        voice.phase2[u] = (u * 0.61) % 1;
      }
      voice.phaseSub[0] = 0;
      voice.fmPhase.fill(0);
      voice.fmFeedback = 0;
      voice.filter.reset();
      voice.filter2.reset();
      voice.ladder.reset();
      voice.highpass.reset();
      voice.previousInput = 0;
      voice.amp.reset();
      voice.filterEnv.reset();
    } else if (this.params.engine === 'sample' && this.sample && !this.vocoding) {
      // A recording starts again from its beginning, so the jump is crossfaded.
      voice.transition = voice.last;
      voice.transitionSamples = this.transitionLength;
    }
    voice.samplePosition = 0;
    voice.sampleData = null;
    voice.sampleLoopFrames = null;
    voice.sampleLevel = -1;
    const sample = this.sample;
    let recording = sample && !sample.frame ? sample.data : null;
    if (sample && !sample.frame && (sample.zones || sample.root !== undefined)) {
      // The recording made nearest this note.
      const midi = 69 + 12 * Math.log2(frequency / 440);
      const { data, rate, loopStart, loopEnd, keyLow, keyHigh } = sample;
      const first: SampleZone = { data, rate, root: sample.root ?? clamp(this.params.sampleRoot, 0, 127, 60), loopStart, loopEnd, keyLow, keyHigh };
      const all = [first, ...(sample.zones ?? [])], key = Math.round(midi);
      // A SoundFont's recordings are each for a range of keys: a note takes one whose range holds it,
      // the nearest root among them. With no ranges, as before, it is the nearest root of them all.
      const holding = all.filter(zone => zone.keyLow !== undefined && zone.keyHigh !== undefined && key >= zone.keyLow && key <= zone.keyHigh);
      const pool = holding.length ? holding : all;
      let chosen = pool[0];
      for (const zone of pool) if (Math.abs(zone.root - midi) < Math.abs(chosen.root - midi)) chosen = zone;
      voice.sampleData = chosen.data;
      voice.sampleScale = chosen.rate / (440 * 2 ** ((chosen.root - 69) / 12));
      voice.sampleLoopFrames = chosen.loopStart !== undefined && chosen.loopEnd !== undefined && chosen.loopEnd - chosen.loopStart >= 2 ? [chosen.loopStart, chosen.loopEnd] : null;
      recording = chosen.data;
    }
    // A note begins where the sound says, as a share of whichever recording it plays.
    const start = clamp(this.params.sampleStart, 0, 1, 0);
    if (recording && start > 0) voice.samplePosition = start * (recording.length - 1);
    // A voice that is still sounding keeps its phase and envelope level, so stealing it cannot click.
    voice.active = true;
    voice.note = message.note;
    voice.id = message.id;
    voice.frequency = startFrequency;
    voice.targetFrequency = frequency;
    voice.velocity = velocity;
    voice.keyOctaves = keyOctaves;
    voice.layer = layer;
    voice.lfoPhase = [0, 0];
    voice.random = this.chance.next();
    voice.randomPhase = 0;
    voice.fmEnv = 1;
    voice.amp.gateOn();
    voice.filterEnv.gateOn();
    voice.age = ++this.age;
    voice.remaining = remaining;
    voice.releaseOverride = 0;
    this.lastFrequency = frequency;
  }

  noteOff(note: string, id?: number): void {
    this.pending = this.pending.filter(entry => entry.note !== note || (id !== undefined && entry.id !== id));
    for (const voice of this.voices) {
      if (voice.active && voice.note === note && (id === undefined || id === voice.id)) this.release(voice);
    }
  }

  allNotesOff(release = 0.03): void {
    this.vocoder?.rewind();
    this.pending = [];
    const coefficient = approachCoefficient(clamp(release, 0.005, 2, 0.03), this.sampleRate, 6.9);
    for (const voice of this.voices) this.release(voice, coefficient);
  }

  private release(voice: Voice, override = 0): void {
    if (!voice.active || voice.amp.stage === 'release') return;
    voice.releaseOverride = override;
    voice.amp.gateOff();
    voice.filterEnv.gateOff();
  }

  // How many notes may sound at once before the ends of let-go ones are cut short: what the watchdog
  // (LaneHost) asks for while this computer cannot keep up. No limit, as in an export, is the sound as it is.
  setTailLimit(limit: number): void { this.tailLimit = limit; }

  // The voices at work, but for those already fading quickly.
  get sounding(): number {
    let count = 0;
    for (const voice of this.voices) if (voice.active && !(voice.amp.stage === 'release' && voice.releaseOverride)) count++;
    return count;
  }

  // Past the limit, the quietest notes already let go are faded out over TAIL_FADE. A held note is never touched.
  private trimTails(): void {
    for (let over = this.sounding - this.tailLimit; over > 0; over--) {
      let quietest: Voice | null = null;
      for (const voice of this.voices) {
        if (voice.active && voice.amp.stage === 'release' && !voice.releaseOverride && (!quietest || voice.amp.level < quietest.amp.level)) quietest = voice;
      }
      if (!quietest) return;
      quietest.releaseOverride = this.tailFade;
    }
  }

  // Puts a change with a time still to come in its place among those waiting, and says so.
  private later(time: number | undefined, change: { update?: ParamUpdate; sample?: SynthSample | null; keep?: boolean }): boolean {
    if (!Number.isFinite(time) || time! * this.sampleRate <= this.frame) return false;
    const frame = Math.round(time! * this.sampleRate);
    let at = this.scheduled.length;
    while (at > 0 && this.scheduled[at - 1].frame > frame) at--;
    this.scheduled.splice(at, 0, { frame, ...change });
    return true;
  }

  private make(change: { update?: ParamUpdate; sample?: SynthSample | null }): void {
    if ('sample' in change) this.setSample(change.sample ?? null);
    else this.setParams(change.update);
  }

  // Forgets the parameter changes still waiting for their time: the transport has stopped. A scene's
  // sound waiting for its first beat is made now instead, since the lane already has it.
  clearScheduledParams(): void {
    const kept = this.scheduled.filter(change => change.keep);
    this.scheduled = [];
    for (const change of kept) this.make(change);
  }

  get idle(): boolean {
    return this.pending.length === 0 && this.voices.every(voice => !voice.active);
  }

  // With no parameter change waiting this is one call to `render`, as it always was. A change
  // due inside the block cuts it there: what is before is rendered, the change is made, and the
  // rest follows.
  process(left: Float32Array, right: Float32Array): void {
    if (this.scheduled.length === 0) { this.render(left, right); return; }
    for (let at = 0; at < left.length;) {
      while (this.scheduled.length && this.scheduled[0].frame <= this.frame) this.make(this.scheduled.shift()!);
      const end = this.scheduled.length ? Math.min(left.length, at + this.scheduled[0].frame - this.frame) : left.length;
      this.render(left.subarray(at, end), right.subarray(at, end));
      at = end;
    }
  }

  private render(left: Float32Array, right: Float32Array): void {
    if (this.tailLimit < this.voices.length) this.trimTails();
    const vocoder = this.vocoding;
    for (let at = 0; at < left.length;) {
      while (this.pending.length && this.pending[0].frame <= this.frame + at) this.startNote(this.pending.shift()!);
      // A chunk ends where the next note begins, so every note in it sounds or falls silent by itself.
      const next = this.pending.length ? this.pending[0].frame - this.frame : Infinity;
      const length = Math.min(left.length - at, CHUNK, next - at);
      this.chunk(left, right, at, length);
      vocoder?.process(left, right, at, length);
      at += length;
    }
    // The lane's own effects. With none switched on this is one comparison and the block is as it was.
    this.inserts.process(left, right, this.params);
    this.frame += left.length;
  }

  // One run of samples with the same notes in it from end to end.
  private chunk(left: Float32Array, right: Float32Array, from: number, length: number): void {
    const p = this.params, s = this.smoothed, c = this.controls, k = this.smoothing;
    const plan = this.plan ??= makePlan(p, this.sample, this.sampleRate, this.routeSource, this.routeDestination, this.routeCount);
    s.gain = c.gain.glide(s.gain, clamp(p.gain, 0, 2, s.gain), k, length);
    s.pan = c.pan.glide(s.pan, clamp(p.pan, -1, 1, s.pan), k, length);
    s.spread = c.spread.glide(s.spread, clamp(p.spread, 0, 1, s.spread), k, length);
    s.detune = c.detune.glide(s.detune, clamp(p.detune, -1200, 1200, s.detune), k, length);
    s.filterFreq = c.filterFreq.glide(s.filterFreq, clamp(p.filterFreq, 20, plan.maxCutoff, s.filterFreq), k, length);
    s.filterQ = c.filterQ.glide(s.filterQ, clamp(p.filterQ, 0.1, 20, s.filterQ), k, length);
    s.pulseWidth = c.pulseWidth.glide(s.pulseWidth, clamp(p.pulseWidth, 0.05, 0.95, s.pulseWidth), k, length);
    this.bend = c.bend.settle(this.bend, this.bendTarget, k, length);
    this.wheel = c.wheel.settle(this.wheel, this.wheelTarget, k, length);
    this.pressure = c.pressure.settle(this.pressure, this.pressureTarget, k, length);
    for (let n = 0; n < 2; n++) this.globalLfoPhase[n] = turn(this.globalPhases[n], this.globalLfoPhase[n], plan.lfoRates[n], length);

    let playing = false;
    for (const voice of this.voices) if (voice.active) { playing = true; this.envelopes(voice, plan, length); }
    if (!playing) {
      left.fill(0, from, from + length);
      right.fill(0, from, from + length);
      return;
    }
    for (let n = 0; n < 2; n++) if (plan.lfoUsed[n] && !plan.lfoRetrigger[n]) shape(this.globalSwings[n], plan.lfoWaves[n], this.globalPhases[n], length);
    if (plan.hisses || plan.random) this.draw(plan, length);

    const { mixLeft, mixRight } = this;
    mixLeft.fill(0, 0, length);
    mixRight.fill(0, 0, length);
    for (const voice of this.voices) {
      if (!voice.active) continue;
      if (voice.sounds > 0) this.sound(voice, plan, length);
      if (voice.sounds < length) { voice.active = false; voice.last = 0; }
    }
    for (let i = 0; i < length; i++) {
      left[from + i] = fastTanh(mixLeft[i]);
      right[from + i] = fastTanh(mixRight[i]);
    }
  }

  // Both of a voice's envelopes, let go on the sample its time runs out.
  private envelopes(v: Voice, plan: Plan, length: number): void {
    const gate = Math.max(0, v.remaining - 1);
    v.remaining -= length;
    v.letGo = v.amp.stage === 'release' ? 0 : length;
    const opening = v.filterEnv.stage;
    let end = this.runEnvelopes(v, plan, 0, Math.min(gate, length));
    if (gate < length && end === gate) {
      if (v.amp.stage !== 'release') v.letGo = gate;
      this.release(v);
      end = this.runEnvelopes(v, plan, gate, length);
    }
    v.sounds = end;
    const resting = v.filterEnv.stage;
    v.filterSteady = opening === resting && (resting === 'sustain' || resting === 'off') && v.filterLevels[0] === v.filterLevels[Math.max(0, end - 1)];
  }

  private runEnvelopes(v: Voice, plan: Plan, from: number, to: number): number {
    const d = this.derived;
    const end = v.amp.run(v.ampLevels, from, to, plan.layered && v.layer === 1 ? d.layerAttack : d.attack, d.decay, d.sustain, v.releaseOverride || d.release);
    const silent = v.filterEnv.run(v.filterLevels, from, end, d.filterAttack, d.filterDecay, d.filterSustain, v.releaseOverride || d.filterRelease);
    if (silent < end) v.filterLevels.fill(0, silent, end);
    return end;
  }

  // The noise and the random source have one sequence each for the whole lane, taken in turn by the voices on
  // every sample, so it is dealt out before the voices are made one by one.
  private draw(plan: Plan, length: number): void {
    const held = plan.lfoRetrigger[0];
    for (let i = 0; i < length; i++) {
      for (const v of this.voices) {
        if (!v.active || i >= v.sounds) continue;
        if (plan.random) {
          // Random: a new value each time the first LFO comes round, held until the next.
          const phase = held ? (v.draftPhase = wrap((i === 0 ? v.lfoPhase[0] : v.draftPhase) + plan.lfoRates[0])) : this.globalPhases[0][i];
          if (phase < v.randomPhase) v.random = this.chance.next();
          v.randomPhase = phase;
          v.randoms[i] = v.random;
        }
        if (plan.hisses) v.hiss[i] = this.noise.next();
      }
    }
  }

  // What the LFOs and the routes do to a voice, from one sample to another. Only what the sound moves is filled in,
  // and nothing else is looked at.
  private modulate(v: Voice, plan: Plan, from: number, to: number): void {
    const m = this.moves, { lfoDepths, lfoTargets, lfoRetrigger } = plan;
    if (plan.movesPitch) m.pitch.fill(0, from, to);
    if (plan.movesFilter) m.filter.fill(0, from, to);
    if (plan.movesRoutedFilter) m.routedFilter.fill(0, from, to);
    if (plan.movesAmp) m.amp.fill(1, from, to);
    if (plan.movesPulse) m.pulse.fill(0, from, to);
    if (plan.movesOsc2) m.osc2.fill(0, from, to);
    if (plan.movesPan) m.pan.fill(0, from, to);
    if (plan.movesFm) m.fm.fill(0, from, to);
    for (let n = 0; n < 2; n++) {
      const depth = lfoDepths[n], swings = lfoRetrigger[n] ? this.ownSwings[n] : this.globalSwings[n], target = lfoTargets[n];
      if (depth === 0) continue;
      if (target === 'pitch') for (let i = from; i < to; i++) m.pitch[i] += swings[i] * depth;
      else if (target === 'vibrato') for (let i = from; i < to; i++) m.pitch[i] += swings[i] * depth / 12;
      else if (target === 'filter') for (let i = from; i < to; i++) m.filter[i] += swings[i] * depth;
      else if (target === 'amp') for (let i = from; i < to; i++) m.amp[i] *= 1 - (depth - swings[i] * depth) * 0.5;
      else if (target === 'pulseWidth') for (let i = from; i < to; i++) m.pulse[i] += swings[i] * depth * 0.45;
    }
    for (let r = 0; r < this.routeCount; r++) {
      const source = this.routeSource[r], depth = this.routeDepth[r], destination = this.routeDestination[r];
      // Each source as it swings (-1 to 1) and as an amount (0 to 1). The LFOs, the key and the random one swing;
      // the rest are amounts, and swing as far as they are.
      const swinging = source <= 1 || source === 5 || source === 6, key = clamp(v.keyOctaves * 0.5, -1, 1);
      const values = source <= 1 ? (lfoRetrigger[source] ? this.ownSwings[source] : this.globalSwings[source]) : source === 2 ? v.ampLevels : source === 3 ? v.filterLevels
        : source === 6 ? v.randoms : source === 7 ? this.controls.wheel.at : source === 8 ? this.controls.pressure.at : null;
      const still = source === 4 ? v.velocity : key;
      for (let i = from; i < to; i++) {
        const swing = values ? values[i] : still;
        if (destination === 0) m.pitch[i] += depth * swing;
        else if (destination === 1) m.osc2[i] += depth * 3 * swing;
        else if (destination === 2) m.routedFilter[i] += depth * 4 * swing;
        else if (destination === 3) {
          const amount = swinging ? (swing + 1) * 0.5 : swing;
          m.amp[i] *= 1 - Math.abs(depth) * (1 - (depth >= 0 ? amount : 1 - amount));
        } else if (destination === 4) m.pulse[i] += depth * 0.45 * swing;
        else if (destination === 5) m.pan[i] += depth * swing;
        else m.fm[i] += depth * swing;
      }
    }
    if (plan.movesOsc2) for (let i = from; i < to; i++) m.osc2[i] = m.osc2[i] !== 0 ? fastExp2(m.osc2[i]) : 1;
  }

  // One voice's part of the chunk, added to the mix.
  private sound(v: Voice, plan: Plan, length: number): void {
    const c = this.controls, d = this.derived, m = this.moves, { source } = this, second = plan.layered && v.layer === 1;
    for (let n = 0; n < 2; n++) {
      if (!plan.lfoRetrigger[n]) continue;
      v.lfoPhase[n] = turn(this.ownPhases[n], v.lfoPhase[n], plan.lfoRates[n], v.sounds);
      if (plan.lfoUsed[n]) shape(this.ownSwings[n], plan.lfoWaves[n], this.ownPhases[n], v.sounds);
    }
    this.modulate(v, plan, 0, v.sounds);
    this.pitch(v, plan, second, v.sounds);

    if (plan.kind === 'fm') this.operators(v, plan);
    else if (plan.kind === 'oscillators') this.oscillators(v, plan);
    else {
      if (plan.kind === 'cycles') v.samplePosition = readCycles(source, v.sounds, plan.sample!.data, plan.frame, plan.frames, plan.scan, plan.fade, v.phase1, this.steps.at, v.samplePosition);
      else this.recording(v, plan, length);
      for (let i = 0; i < v.sounds; i++) source[i] *= plan.oscLevel;
      if (plan.secondRuns) addOscillator(source, v.sounds, plan.type2, v.phase2, 0, this.steps.at, 1, true, d.osc2Ratio, plan.movesOsc2 ? m.osc2 : null, null, plan.osc2Level, 1);
    }
    // A recording that ran out may have ended the voice sooner than its envelope would.
    const count = v.sounds;
    if (d.driveGain > 1) for (let i = 0; i < count; i++) source[i] = fastTanh(source[i] * d.driveGain) * d.driveMakeup;
    const tone = this.filter(v, plan, second, count);

    const { mixLeft, mixRight } = this, { ampLevels } = v, gains = c.gain.at, velocityGain = 1 - plan.velocityAmp * (1 - v.velocity);
    // The level, in place: from here `source` is the voice as it is heard.
    if (plan.movesAmp) for (let i = 0; i < count; i++) source[i] = tone[i * 2 + 1] * ampLevels[i] * m.amp[i] * velocityGain * gains[i] * VOICE_LEVEL;
    else for (let i = 0; i < count; i++) source[i] = tone[i * 2 + 1] * ampLevels[i] * velocityGain * gains[i] * VOICE_LEVEL;
    if (plan.layered) { const share = second ? d.layerSecond : d.layerFirst; for (let i = 0; i < count; i++) source[i] *= share; }
    for (let i = 0; i < count && v.transitionSamples > 0; i++) {
      const blend = v.transitionSamples / this.transitionLength;
      source[i] = source[i] * (1 - blend) + v.transition * blend;
      v.transitionSamples--;
    }
    if (count > 0) v.last = source[count - 1];

    const apart = plan.layered ? (second ? plan.layerWidth : -plan.layerWidth) : 0, reach = clamp(v.keyOctaves / 3 - 0.25, -1, 1);
    const angleAt = (pan: number, spread: number, place: number) => (clamp(pan + reach * spread + place, -1, 1) + 1) * Math.PI / 4;
    if (c.pan.steady && c.spread.steady && !plan.movesPan) {
      const angle = angleAt(c.pan.at[0], c.spread.at[0], 0 + apart), l = Math.cos(angle), r = Math.sin(angle);
      for (let i = 0; i < count; i++) { mixLeft[i] += source[i] * l; mixRight[i] += source[i] * r; }
    } else {
      for (let i = 0; i < count; i++) {
        const angle = angleAt(c.pan.at[i], c.spread.at[i], (plan.movesPan ? m.pan[i] : 0) + apart);
        mixLeft[i] += source[i] * Math.cos(angle);
        mixRight[i] += source[i] * Math.sin(angle);
      }
    }
  }

  // How far the voice's oscillators move on each sample: its note, gliding, bent and moved.
  private pitch(v: Voice, plan: Plan, second: boolean, length: number): void {
    const { detune, bend } = this.controls, { steps } = this, d = this.derived, moved = plan.movesPitch ? this.moves.pitch : null, target = v.targetFrequency;
    const onward = (frequency: number) => (d.glideStep ? (frequency < target ? Math.min(target, frequency * d.glideStep) : Math.max(target, frequency / d.glideStep))
      : frequency + (target - frequency) * d.glide);
    const exponentAt = (i: number) => detune.at[i] / 1200 + (moved ? moved[i] : 0) + bend.at[i] * BEND_SEMITONES / 12;
    const stepOf = (frequency: number, factor: number) => clamp((second ? frequency * d.layerRatio : frequency) * factor / this.sampleRate, MIN_STEP, MAX_STEP);
    if (!moved && detune.steady && bend.steady && onward(v.frequency) === v.frequency) {
      steps.hold(stepOf(v.frequency, fastExp2(exponentAt(0))), length);
      return;
    }
    let { frequency } = v, known = Number.NaN, factor = 1;
    for (let i = 0; i < length; i++) {
      frequency = onward(frequency);
      const exponent = exponentAt(i);
      if (exponent !== known) { known = exponent; factor = fastExp2(exponent); }
      steps.at[i] = stepOf(frequency, factor);
    }
    v.frequency = frequency;
    steps.steady = false;
  }

  private oscillators(v: Voice, plan: Plan): void {
    const d = this.derived, { source, widths } = this, steps = this.steps.at, length = v.sounds, bends = plan.movesOsc2 ? this.moves.osc2 : null;
    if (plan.type1 === 'square' || !plan.apart) {
      const own = this.controls.pulseWidth.at, moved = plan.movesPulse ? this.moves.pulse : null;
      for (let i = 0; i < length; i++) widths[i] = clamp(own[i] + (moved ? moved[i] : 0), 0.05, 0.95, 0.5);
    }
    source.fill(0, 0, length);
    for (let u = 0; u < d.unisonCount; u++) {
      const ratio = d.unisonRatios[u], level = d.unisonLevels[u];
      if (!plan.apart) {
        addJoined(source, length, plan.type1, plan.type2, v.phase1, v.phase2, u, steps, ratio, d.osc2Ratio, bends, widths, plan.sync, plan.oscLevel, plan.osc2Level, plan.ringLevel, level);
        continue;
      }
      addOscillator(source, length, plan.type1, v.phase1, u, steps, ratio, false, 1, null, widths, plan.oscLevel, level);
      if (plan.secondRuns) addOscillator(source, length, plan.type2, v.phase2, u, steps, ratio, true, d.osc2Ratio, bends, null, plan.osc2Level, level);
    }
    if (plan.subLevel > 0) addOscillator(source, length, 'square', v.phaseSub, 0, steps, 0.5, false, 1, null, null, plan.subLevel, 1);
    if (plan.hisses) for (let i = 0; i < length; i++) source[i] += v.hiss[i] * plan.noiseLevel;
    for (let i = 0; i < length; i++) source[i] *= d.mixScale;
  }

  private operators(v: Voice, plan: Plan): void {
    const { fmDecay } = this.derived, depths = this.widths, moved = plan.movesFm ? this.moves.fm : null, touch = 0.4 + 0.6 * v.velocity;
    for (let i = 0; i < v.sounds; i++) {
      v.fmEnv += (0.2 - v.fmEnv) * fmDecay;
      depths[i] = (!moved || moved[i] === 0 ? plan.fmIndex : clamp(plan.fmIndex + moved[i], 0, 1)) * v.fmEnv * touch;
    }
    v.fmFeedback = addOperators(this.source, v.sounds, plan.algorithm, v.fmPhase, this.steps.at, plan.fmRatio, depths, plan.fmFeedback, v.fmFeedback);
  }

  // A recording, read at the speed of the note. Played once and finished, it lets the voice go.
  private recording(v: Voice, plan: Plan, length: number): void {
    const { source } = this, steps = this.steps.at, data = v.sampleData ?? plan.sample!.data, end = data.length - 1, scale = v.sampleData ? v.sampleScale : plan.sampleScale, { loopFrom, loopTo } = plan;
    // A loop too short to hold a sample is the whole recording. A recording with a loop of its
    // own (a SoundFont's) goes round that, unless the sound's loop points have been moved.
    const own = v.sampleLoopFrames && loopFrom === 0 && loopTo === 1 ? v.sampleLoopFrames : null;
    const whole = !own && (loopTo - loopFrom) * end < 2;
    const from = own ? own[0] : whole ? 0 : loopFrom * end, round = own ? Math.min(own[1], end) : whole ? end : loopTo * end;
    // The last of the loop is faded into what the recording has just before the loop's
    // start, which is what leads into the start, so the join does not click. A loop from
    // the very beginning has nothing before it and goes round as it is.
    const fade = Math.min(from, (round - from) / 2, plan.loopFade);
    for (let i = 0; i < v.sounds; i++) {
      const advance = steps[i] * scale;
      // Within an octave above its own pitch the recording is read as it is. Faster than
      // that, a copy with its top taken out is read, and the copy is changed only once the
      // speed is plainly past the next octave, so a vibrato across one does not flicker.
      const wanted = advance < 2 ? 0 : advance < 4 ? 1 : advance < 8 ? 2 : 3;
      if (wanted !== v.sampleLevel && (v.sampleLevel < 0 || advance >= 2.2 * 2 ** v.sampleLevel || advance < 0.9 * 2 ** v.sampleLevel)) v.sampleLevel = wanted;
      const copy = v.sampleLevel > 0 ? this.sampleCopies.get(data)?.[v.sampleLevel - 1] : undefined;
      const read = copy ?? data, shrink = copy ? 1 / 2 ** v.sampleLevel : 1;
      let at = v.samplePosition, lead = -1, leadMix = 0, sample = 0;
      if (plan.sampleLoop) {
        if (at >= round) at = from + (at - round) % (round - from);
        if (fade >= 1 && at > round - fade) {
          leadMix = (at - (round - fade)) / fade;
          lead = at - (round - from);
        }
      }
      if (at < end) {
        const place = at * shrink, index = Math.floor(place), here = read[index];
        sample = here + ((read[index + 1] ?? here) - here) * (place - index);
        if (lead >= 0) {
          const led = lead * shrink, before = Math.floor(led), then = read[before];
          sample += (then + ((read[before + 1] ?? then) - then) * (led - before) - sample) * leadMix;
        }
      } else if (!plan.secondRuns && i < v.letGo) {
        // The voice is let go, so a held key does not keep it from another note, and fades from the next sample on.
        // With the second oscillator sounding beside it, the note goes on.
        v.amp.level = v.ampLevels[i]; v.amp.stage = 'release';
        v.filterEnv.level = v.filterLevels[i]; v.filterEnv.stage = 'release';
        v.releaseOverride = 0;
        v.letGo = i;
        v.filterSteady = false;
        v.sounds = this.runEnvelopes(v, plan, i + 1, length);
        this.modulate(v, plan, i + 1, v.sounds);
      }
      source[i] = sample;
      v.samplePosition = at + advance;
    }
  }

  // The filter. Returns the sound at twice the rate, the second of each two samples being the one to hear: run
  // twice a sample, cheap 2x oversampling keeps resonance clean near Nyquist.
  private filter(v: Voice, plan: Plan, second: boolean, length: number): Float64Array {
    const c = this.controls, { source, doubled, filtered, coefficients, dampings } = this, m = this.moves, rate = this.sampleRate * 2;
    const swept = plan.movesFilter ? m.filter : null, routed = plan.movesRoutedFilter ? m.routedFilter : null, levels = v.filterLevels, envelope = plan.envAmount * 5;
    const tracked = plan.keyTracking * v.keyOctaves, touched = plan.velocityFilter * 3 * (v.velocity - 0.5);
    const octavesAt = (i: number) => {
      const octaves = (swept && swept[i] !== 0 ? clamp(swept[i], -1, 1) * 2 : 0) + envelope * levels[i] + tracked + touched + (routed ? routed[i] : 0);
      return second ? octaves + plan.layerBrightness : octaves;
    };
    const cutoffOf = (frequency: number, power: number) => clamp(frequency * power, 20, plan.maxCutoff, 1000);
    if (!swept && !routed && c.filterFreq.steady && (envelope === 0 || v.filterSteady)) coefficients.hold(svfCoefficient(cutoffOf(c.filterFreq.at[0], fastExp2(octavesAt(0))), rate), length);
    else {
      let knownOctaves = Number.NaN, power = 1, knownCutoff = Number.NaN, g = 0;
      for (let i = 0; i < length; i++) {
        const octaves = octavesAt(i);
        if (octaves !== knownOctaves) { knownOctaves = octaves; power = fastExp2(octaves); }
        const cutoff = cutoffOf(c.filterFreq.at[i], power);
        if (cutoff !== knownCutoff) { knownCutoff = cutoff; g = svfCoefficient(cutoff, rate); }
        coefficients.at[i] = g;
      }
      coefficients.steady = false;
    }
    const peaks = c.filterQ.at;
    if (c.filterQ.steady) dampings.hold(plan.ladder ? ladderFeedback(peaks[0]) : 1 / peaks[0], length);
    else { for (let i = 0; i < length; i++) dampings.at[i] = plan.ladder ? ladderFeedback(peaks[i]) : 1 / peaks[i]; dampings.steady = false; }
    if (plan.highpassG > 0) {
      for (let i = 0; i < length; i++) {
        // The MS-20's high-pass has the same peak as its low-pass and distorts the same way; any other is plain.
        v.highpass.tick(source[i], plan.highpassG, plan.ms20 ? 1 / peaks[i] + MS20_HOLD * v.highpass.bp * v.highpass.bp : Math.SQRT2);
        source[i] = v.highpass.hp;
      }
    }
    let before = v.previousInput;
    for (let i = 0; i < length; i++) {
      const now = source[i];
      doubled[i * 2] = (before + now) * 0.5;
      doubled[i * 2 + 1] = now;
      before = now;
    }
    v.previousInput = before;
    const steady = coefficients.steady && dampings.steady;
    if (plan.ladder) { v.ladder.run(doubled, filtered, length * 2, coefficients.at, dampings.at, 1, steady); return filtered; }
    if (plan.ms20) {
      for (let i = 0; i < length * 2; i++) {
        v.filter.tick(doubled[i], coefficients.at[i >> 1], dampings.at[i >> 1] + MS20_HOLD * v.filter.bp * v.filter.bp);
        filtered[i] = v.filter.lp;
      }
      return filtered;
    }
    v.filter.run(doubled, filtered, length * 2, coefficients.at, dampings.at, 1, steady, this.params.filterType);
    if (!this.derived.twoStage) return filtered;
    v.filter2.run(filtered, doubled, length * 2, coefficients.at, SECOND_STAGE, 1, coefficients.steady, this.params.filterType);
    return doubled;
  }
}

// What a sound is made of, and what moves in it, worked out from its parameters.
function makePlan(p: VoiceParams, laneSample: SynthSample | null, sr: number, routeSource: Int8Array, routeDestination: Int8Array, routeCount: number) {
  const maxCutoff = Math.min(20000, sr * 0.45);
  // The sample engine, when it has a recording. Without one the lane plays its oscillators.
  // A lane that speaks plays them too: its recording is only heard through the vocoder.
  const sample = p.engine === 'sample' && (p.sampleVocode === 'off' || laneSample?.frame) ? laneSample : null;
  // A table of single cycles: how long each is, how many there are, how fast they are stepped
  // through, and how much of each step is a crossfade into the next.
  const frame = sample?.frame ? Math.floor(sample.frame) : 0, frames = frame > 1 ? Math.floor(sample!.data.length / frame) : 0;
  // The part that goes round, as shares of the recording. The whole of it unless the sound says.
  const loopFrom = clamp(p.sampleLoopStart, 0, 1, 0), loopTo = Math.max(loopFrom, clamp(p.sampleLoopEnd, 0, 1, 1));
  const osc2Level = p.osc2Enabled ? clamp(p.osc2Level, 0, 1) : 0;
  // Ring modulation and sync both need the second oscillator running, whether or not it is heard itself.
  const ringLevel = p.osc2Enabled ? clamp(p.ringLevel, 0, 1, 0) : 0, sync = p.osc2Enabled && p.osc2Sync, secondRuns = osc2Level > 0 || ringLevel > 0;
  const lfoDepths = [p.lfo1Enabled ? clamp(p.lfo1Depth, 0, 1) : 0, p.lfo2Enabled ? clamp(p.lfo2Depth, 0, 1) : 0], lfoTargets = [p.lfo1Target, p.lfo2Target];
  const routes = Array.from({ length: routeCount }, (_, r) => ({ source: routeSource[r], destination: routeDestination[r] }));
  const sweeps = (...targets: string[]) => lfoDepths.some((depth, n) => depth !== 0 && targets.includes(lfoTargets[n])), goesTo = (destination: number) => routes.some(route => route.destination === destination);
  const kind: 'fm' | 'cycles' | 'recording' | 'oscillators' = p.engine === 'fm' ? 'fm' : !sample ? 'oscillators' : frames > 0 ? 'cycles' : 'recording';
  const noiseLevel = clamp(p.noiseLevel, 0, 1), lowpass = p.filterType === 'lowpass';
  // A high-pass before the filter. Under 20 Hz there is none, and the sound is what it was before there could be.
  const highpassCutoff = clamp(p.filterHighpass, 0, maxCutoff, 0);
  return {
    kind, maxCutoff, sample, frame, frames, scan: clamp(p.sampleScan, 0, 40, 2) / sr, fade: clamp(p.sampleFade, 0, 1, 1),
    sampleLoop: p.sampleLoop, loopFrom, loopTo,
    // The longest a loop's end is faded into what comes before its start: a hundredth of a second.
    loopFade: sample ? sample.rate * 0.01 : 0,
    // How many of the recording's frames one cycle of a note is worth, at the note it was recorded at.
    sampleScale: sample ? sample.rate / (440 * 2 ** ((clamp(sample.root ?? p.sampleRoot, 0, 127, 60) - 69) / 12)) : 0,
    type1: p.oscType, type2: p.osc2Type, oscLevel: clamp(p.oscLevel, 0, 1, 1), osc2Level, ringLevel, sync, secondRuns,
    // Two oscillators with nothing between them, as in most sounds, are made one after the other.
    apart: !secondRuns || (!sync && ringLevel === 0),
    subLevel: clamp(p.subLevel, 0, 1), noiseLevel, hisses: kind === 'oscillators' && noiseLevel > 0,
    lfoRates: [clamp(p.lfo1Rate, 0, 100) / sr, clamp(p.lfo2Rate, 0, 100) / sr], lfoDepths, lfoTargets,
    lfoWaves: [p.lfo1Waveform, p.lfo2Waveform], lfoRetrigger: [p.lfo1Retrigger, p.lfo2Retrigger],
    lfoUsed: [0, 1].map(n => lfoDepths[n] !== 0 || routes.some(route => route.source === n)),
    random: routes.some(route => route.source === 6),
    movesPitch: sweeps('pitch', 'vibrato') || goesTo(0), movesOsc2: goesTo(1), movesFilter: sweeps('filter'), movesRoutedFilter: goesTo(2),
    movesAmp: sweeps('amp') || goesTo(3), movesPulse: sweeps('pulseWidth') || goesTo(4), movesPan: goesTo(5), movesFm: goesTo(6),
    velocityAmp: clamp(p.velocityAmp, 0, 1, 1), velocityFilter: clamp(p.velocityFilter, 0, 1),
    envAmount: clamp(p.filterEnvAmount, -1, 1), keyTracking: clamp(p.filterKeyTracking, 0, 1),
    fmRatio: clamp(p.fmRatio, 0.25, 16, 2), fmIndex: clamp(p.fmIndex, 0, 1), fmFeedback: clamp(p.fmFeedback, 0, 1), algorithm: Math.round(clamp(p.fmAlgorithm, 0, 3)),
    ladder: p.filterModel === 'ladder' && lowpass, ms20: p.filterModel === 'ms20' && lowpass, highpassG: highpassCutoff >= 20 ? svfCoefficient(highpassCutoff, sr) : 0,
    // The second layer. With one layer nothing here is used, and the sound is what it was before there could be two.
    layered: p.layerEnabled, layerBrightness: clamp(p.layerBrightness, -3, 3, 0), layerWidth: clamp(p.layerWidth, 0, 1, 0),
  };
}
type Plan = ReturnType<typeof makePlan>;
