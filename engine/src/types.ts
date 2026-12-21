export type OscillatorType = 'sine' | 'square' | 'sawtooth' | 'triangle';

export interface FxSendLevels {
  reverb: number;
  delay: number;
  drive: number;
  phaser: number;
  chorus?: number;
  // sends to the two aux buses (EffectsLoopState.aux). Absent means 0, as before they existed.
  auxA?: number;
  auxB?: number;
}

// What an aux bus is pointed at: an echo (delay with feedback), the Hall reverb, or a chorus.
export type AuxKind = 'echo' | 'hall' | 'chorus';
export const AUX_KINDS: AuxKind[] = ['echo', 'hall', 'chorus'];
export interface AuxBus {
  kind: AuxKind;
  // how loud the bus comes back, 0 to 1; at 0 it is silent whatever is sent to it
  level: number;
  // The bus's first and second setting, by kind. Echo: its time in seconds and its feedback.
  // Hall: its decay in seconds and its damping. Chorus: its rate in Hz and its depth.
  main: number;
  shape: number;
  // follow the tempo with the echo's time or the chorus's rate; absent means off
  sync?: RateSync;
}

// A rate that follows the tempo: once every so many bars, or once every note of this length.
// A note value, a dotted one (d, half as long again) or a triplet (t, two thirds as long).
export type RateSync = 'off' | '8bar' | '4bar' | '2bar' | '1bar' | '1/2' | '1/4d' | '1/4' | '1/4t' | '1/8d' | '1/8' | '1/8t' | '1/16' | '1/16t';
export const RATE_SYNCS: RateSync[] = ['off', '8bar', '4bar', '2bar', '1bar', '1/2', '1/4d', '1/4', '1/8d', '1/4t', '1/8', '1/8t', '1/16', '1/16t'];

export type DelaySync = 'off' | '1/4' | '1/8d' | '1/8' | '1/8t' | '1/16';

export interface EffectsLoopState {
  enabled: boolean;
  returns: {
    synth: number;
    drums: number;
  };
  drive: {
    enabled: boolean;
    amount: number;
    tone: number;
    // how it clips: absent is the smooth curve it always had
    kind?: DriveKind;
  };
  phaser: {
    enabled: boolean;
    rate: number;
    // follow the tempo instead of `rate`; absent means off, as before it existed
    sync?: RateSync;
    depth: number;
    feedback: number;
    mix: number;
  };
  delay: {
    enabled: boolean;
    time: number;
    feedback: number;
    mix: number;
    // a note value that sets the time from the tempo; absent or 'off' uses `time`
    sync?: DelaySync;
    // how much darker each repeat is than the one before, 0 to 1, as a tape or an analogue delay; absent is none
    color?: number;
    // how far the time wavers, 0 to 1, as worn tape does: a slow wow and a quicker flutter; absent is none
    wow?: number;
  };
  reverb: {
    enabled: boolean;
    decay: number;
    mix: number;
    // seconds of silence before the tail, and how fast its highs die away (0 to 1).
    // Both absent or zero is the plain reverb older projects were made with.
    preDelay?: number;
    damping?: number;
    // Which reverb: absent or 'room' is the convolver every project had before there was a choice,
    // 'hall' the one made of delay lines, 'spring' a spring tank. 'room' is never stored.
    kind?: 'room' | 'hall' | 'spring';
  };
  // Absent means off, so older projects still match the expected shape.
  chorus?: {
    enabled: boolean;
    rate: number;
    // follow the tempo instead of `rate`; absent means off
    sync?: RateSync;
    depth: number;
    mix: number;
  };
  // The two aux buses, A then B. Absent means the two a project starts with (an echo and a Hall,
  // see auxSettings.ts), which nothing is sent to until a send is raised.
  aux?: AuxBus[];
  // Three bands on the whole mix, in decibels.
  eq?: {
    enabled: boolean;
    low: number;
    mid: number;
    high: number;
  };
}

// 'pitch' is up to an octave either way; 'vibrato' is the same movement scaled to one semitone.
export type LfoTarget = 'pitch' | 'filter' | 'amp' | 'pulseWidth' | 'vibrato';
// Something that moves, and something it can move. A route sends one to the other by an amount.
export type ModSource = 'lfo1' | 'lfo2' | 'ampEnv' | 'filterEnv' | 'velocity' | 'key' | 'random' | 'modWheel' | 'pressure';
export type ModDestination = 'pitch' | 'osc2Pitch' | 'filter' | 'amp' | 'pulseWidth' | 'pan' | 'fmIndex';
export interface ModRoute {
  source: ModSource;
  destination: ModDestination;
  // -1 to 1. At 1 a source swings the pitch an octave, the second oscillator three octaves,
  // the filter four octaves, the level from nothing to full, the pan from side to side.
  depth: number;
}
export const MAX_MOD_ROUTES = 8;
export const MOD_SOURCES: ModSource[] = ['lfo1', 'lfo2', 'ampEnv', 'filterEnv', 'velocity', 'key', 'random', 'modWheel', 'pressure'];
export const MOD_DESTINATIONS: ModDestination[] = ['pitch', 'osc2Pitch', 'filter', 'amp', 'pulseWidth', 'pan', 'fmIndex'];

export type FilterModel = 'svf' | 'ladder' | 'ms20';
export type SynthEngineMode = 'subtractive' | 'fm' | 'sample';
export type SynthVoiceMode = 'poly' | 'mono';

export interface SynthLfo {
  enabled: boolean;
  target: LfoTarget;
  waveform: OscillatorType;
  rate: number;
  depth: number;
  sync?: boolean;
  // false keeps one free-running LFO for the lane instead of restarting it on every note
  retrigger?: boolean;
}

export interface SynthEnvelope {
  attack: number;
  decay: number;
  sustain: number;
  release: number;
}

export interface SynthParameters {
  hold: boolean;
  gain: number;
  fxReturn: number;
  pan: number;
  spread?: number;
  engine?: SynthEngineMode;
  voiceMode?: SynthVoiceMode;
  oscillator2?: {
    enabled: boolean;
    type: OscillatorType;
    semitones: number;
    detune: number;
    level: number;
    // hard sync: the second oscillator starts its wave again each time the first does, so it
    // takes the first one's pitch and its own tuning becomes its tone. Absent means off.
    sync?: boolean;
  };
  mixer?: {
    sub: number;
    noise: number;
    // how loud the first oscillator is, 0 to 1. Absent means 1, as it always was before it
    // could be turned down; at 0 a sound can be made of noise, the sub or the second oscillator alone.
    osc?: number;
    // ring modulation: how much of the two oscillators multiplied together is in the sound,
    // 0 to 1. Absent means none. It needs the second oscillator switched on.
    ring?: number;
  };
  filterEnvelope?: SynthEnvelope;
  velocity?: {
    amp: number;
    filter: number;
  };
  // several detuned copies of the oscillators per note; 1 voice is off
  unison?: {
    voices: number;
    detune: number;
    // how loud the copies either side of the middle one are, 0 to 1. Absent means 1: all alike,
    // as they always were. It only does anything with an odd number of copies, which has a middle.
    mix?: number;
  };
  // the imported sample a lane set to the sample engine plays in place of its oscillators.
  // Absent, or with no id, means none, and the lane plays its oscillators. The audio itself is
  // in this browser's sample store, as a drum lane's is.
  sample?: {
    id?: string;
    // the MIDI note at which the sample plays at the pitch it was recorded, 0 to 127
    root: number;
    // go round again from the start while the note is held, instead of playing once
    loop: boolean;
    // one of the sounds that come with the app, by name, played instead of an imported sample.
    // Absent means none. A name this copy of the app does not have plays the oscillators.
    wave?: string;
    // for a built-in sound that is a sequence of waves: how many it steps through a second,
    // and how much of each step is spent crossfading into the next, 0 (none) to 1 (all of it)
    scan?: number;
    fade?: number;
    // step through the sequence in time with the tempo instead of at `scan`; absent means off
    sync?: RateSync;
    // where in a recording a note begins, and the part of it that goes round while `loop` is on,
    // each a share of the recording's length from 0 to 1. Absent means the whole of it: a start
    // of 0, a loop from 0 to 1. A sequence of waves has none of these.
    start?: number;
    // the vocoder: the recording is speech, and gives its words to the lane's own oscillators, which play in
    // place of it. `phrase`: each note says it all; `word`: each note says the next word; `run`: the words go on
    // under the notes. Absent (`off`, which is not stored) means the recording is played as any other. Not for a sequence of waves.
    vocode?: 'phrase' | 'word' | 'run' | 'off';
    loopStart?: number;
    loopEnd?: number;
  };
  // a second layer on every note: the same sound again, tuned, filtered, faded in and placed
  // differently. Absent or not enabled means one layer, as there always was. Two layers take
  // two voices a note, so half as many notes can sound at once.
  layer?: {
    enabled: boolean;
    // the balance between the two, 0 (the first alone) to 1 (the second alone)
    mix: number;
    // the second layer's tuning against the first, in cents
    detune: number;
    // the second layer's filter against the first's, in octaves
    brightness: number;
    // seconds added to the second layer's attack, so it swells in under the first
    attack: number;
    // how far apart the two are placed, 0 (together) to 1 (one each side)
    width: number;
  };
  // how far a kick drum pulls this lane's level down, 0 to 1
  duck?: number;
  // the lane's own effects, after its voices and before its level reaches the mixer, in the order
  // drive, tone, chorus, delay. Absent means none, as it was before they existed; a value at its
  // neutral setting (0) leaves that effect out. Tempo-synced rates are note values, as elsewhere.
  inserts?: {
    // saturation, 0 to 1
    drive?: number;
    // -1 to 1: below 0 a low-pass sweeping down, above 0 a high-pass sweeping up
    tone?: number;
    chorus?: { mix: number; depth: number; rate: number; sync?: RateSync };
    delay?: { mix: number; time: number; feedback: number; sync?: RateSync };
  };
  fm?: {
    algorithm: number;
    ratio: number;
    index: number;
    decay: number;
    feedback: number;
  };
  portamento: {
    enabled: boolean;
    glide: number;
    // Roadmap 18. A poly lane glides only into a note played while another key is held, as a mono
    // lane always has (fingered). False or absent: a poly lane glides into every note.
    fingered?: boolean;
    // Glide at a steady rate in pitch, `glide` being the seconds an octave takes, so a wider leap
    // takes longer. False or absent: every glide takes about `glide`, whatever the distance.
    speed?: boolean;
    // The glide time as a note value at the tempo, in place of `glide`'s seconds. Absent: off.
    sync?: RateSync;
  };
  arpeggiator: {
    enabled: boolean;
    mode: 'up' | 'down' | 'updown' | 'downup' | 'random' | 'converge' | 'diverge';
    rate: '1/4' | '1/8' | '1/16' | '1/32';
    gate: number;
    // how many octaves it runs through, 1 to 3. Absent means as it was before there was a choice:
    // a single note through three octaves, a chord through its own notes once.
    octaves?: number;
    // Hold: a chord played into the arpeggiator keeps going after its keys come up, until the next
    // chord or Hold is switched off. Live keys only; the steps never use it. Absent: off, as before.
    hold?: boolean;
  };
  oscillator: {
    type: OscillatorType;
    detune: number;
    pulseWidth?: number;
  };
  lfo1: SynthLfo;
  lfo2: SynthLfo;
  // further routes from a source to a destination, on top of where each LFO is already sent.
  // Absent or empty means none, as there were none before routes existed. At most MAX_MOD_ROUTES.
  modMatrix?: ModRoute[];
  filter: {
    frequency: number;
    q: number;
    type: BiquadFilterType;
    // signed filter-envelope depth, where 1 sweeps the cutoff up five octaves
    envAmount?: number;
    keyTracking?: number;
    drive?: number;
    // 12 or 24 dB per octave; 24 applies to low-pass, high-pass and band-pass
    slope?: number;
    // which filter the low-pass is: 'svf', the clean state-variable one every sound had before
    // there was a choice; 'ladder', a four-pole ladder; or 'ms20', a two-pole whose resonance
    // distorts. Absent means 'svf'. A ladder is always four poles and an 'ms20' always two, and
    // both are low-passes only: any other type uses the state-variable filter.
    model?: FilterModel;
    // the cutoff in Hz of a high-pass the sound goes through before the filter above. Absent or
    // under 20 means there is none, as there was not before it existed.
    highpass?: number;
  };
  envelope: SynthEnvelope;
  fxSends: FxSendLevels;
  effects: {
    reverb: {
      enabled: boolean;
      wet: number;
      decay: number;
    };
    delay: {
      enabled: boolean;
      wet: number;
      time: number;
      feedback: number;
    };
  };
}

export type SynthModelId = 'generic' | 'minimoog-model-d' | 'juno-106' | 'dx7' | 'tb-303' | 'prophet-5' | 'sh-101' | 'pro-one' | 'jupiter-8' | 'ob-xa' | 'jp-8000' | 'mono-poly' | 'polysix' | 'ms-20' | 'odyssey' | 'virus' | 'cs-80' | 'm1' | 'd-50' | 'wavestation';

export interface SynthModelParams {
  macro1: number;
  macro2: number;
  macro3: number;
  macro4: number;
}

export interface SequencerStep {
  active: boolean;
  note?: string;
  velocity: number;
  // hold this note into the next step so a mono lane glides instead of retriggering
  slide?: boolean;
  // further notes sounding with `note`, making the step a chord
  notes?: string[];
  // how many steps the notes last; absent means one
  length?: number;
  // how many steps each note lasts, lowest note first, where the notes of a chord differ. Absent
  // means every note lasts `length`, as they all did before a note could have its own. `length`
  // is then the longest of them, so anything that only knows `length` still gets the step's extent.
  lengths?: number[];
  // how often the step plays, 0 to 1; absent means always
  probability?: number;
  // hits packed evenly into the step's length; absent means one
  ratchet?: number;
  // how late the step starts, as a fraction of a step (0 to under 1); absent means on the step
  offset?: number;
  // how long after the note below each note of a chord starts, as a fraction of a step (up to
  // a half); absent means all together
  strum?: number;
}

export interface Pattern {
  id: string;
  name: string;
  steps: SequencerStep[];
  tempo: number;
  // how many bars the steps cover: 1, 2, 4 or 8. Absent means one.
  bars?: number;
  // knob movements kept with the steps. Absent means none, as every pattern was before there were any.
  automation?: Automation;
  // Which of those parameters glide from each step's value to the next step's that has one, instead of
  // being held (docs/PROJECT_AUTOMATION_PLAN.md, stage 2). Absent means none, as every pattern was before.
  automationRamps?: string[];
  // the steps after which the lane starts again, when fewer than it has (a 12-step loop against bars of 16):
  // counted on from the start of the scene's pass. Absent means the lane's whole length, as before.
  loop?: number;
}

// A lane's automation: for each parameter that has any (named as in the UI's table of lane
// parameters), a value for every step of the pattern, or null where the step has none and plays
// the sound's own setting.
export type Automation = Record<string, Array<number | null>>;

export type DrumInstrument = 'kick' | 'snare' | 'openHH' | 'closedHH' | 'ride' | 'crash' | 'snare2' | 'clap';
// A row added to the drum machine after the eight drums (docs/DRUM_ROWS_PLAN.md): it plays a
// sample only, an imported one or one of the app's recordings, and is stored only once added.
export type ExtraDrum = 'extra1' | 'extra2' | 'extra3' | 'extra4' | 'extra5' | 'extra6' | 'extra7' | 'extra8';
export const EXTRA_DRUMS: ExtraDrum[] = ['extra1', 'extra2', 'extra3', 'extra4', 'extra5', 'extra6', 'extra7', 'extra8'];
// A row of the drum machine of either kind.
export type DrumRow = DrumInstrument | ExtraDrum;
export type DrumKitId = 'clean-analog' | 'punchy-modern' | 'lofi-dirty' | 'tr-808' | 'tr-909' | 'linndrum' | 'oberheim-dmx' | 'tr-707' | 'recorded' | 'gogodze' | 'swirly';
export type DrumKitModelVariant = 'analog' | 'modern' | 'dirty';

export type CymbalType = 'crash' | 'ride' | 'bell' | 'splash';
export const CYMBAL_TYPES: CymbalType[] = ['crash', 'ride', 'bell', 'splash'];

// Other percussion a lane can be instead of its own drum, in any kit. A choice is stored only when it is not the lane's own drum.
export type PercType = 'tambourine' | 'shaker' | 'cowbell' | 'sidestick' | 'conga' | 'bongo';
// An added row may be any of them.
export const PERC_CHOICES: Partial<Record<DrumRow, PercType[]>> = {
  clap: ['tambourine', 'shaker', 'cowbell'], snare: ['sidestick'], snare2: ['conga'], ride: ['bongo'],
  ...Object.fromEntries(EXTRA_DRUMS.map(row => [row, ['tambourine', 'shaker', 'cowbell', 'sidestick', 'conga', 'bongo']])),
};

export interface DrumSettings {
  volume: number;
  tone: number;
  extra: number;
  tune?: number;
  humanize?: number;
  pan?: number;
  cymbalType?: CymbalType;
  percType?: PercType;
  // How much of this drum reaches the shared delay and the shared reverb, as a share from 0 to 1 of
  // what the kit's own send lets through. Absent means 1: all of it, as before a drum had its own.
  delaySend?: number;
  reverbSend?: number;
}

export type DrumInstrumentDefaults = Record<DrumInstrument, DrumSettings>;

export interface DrumKitMetadata {
  id: DrumKitId;
  name: string;
  description: string;
  modelVariant: DrumKitModelVariant;
}

export interface DrumKitDefinition extends DrumKitMetadata {
  instrumentDefaults: DrumInstrumentDefaults;
}

export interface DrumKitSelectionState {
  selectedKitId: DrumKitId;
}

export interface DrumTrack {
  steps: boolean[];
  stepVelocities?: number[];
  // chance from 0 to 1 that a step plays each time round; missing means always
  stepProbabilities?: number[];
  // hits packed evenly into one step, 1 to 4; missing means one
  stepRatchets?: number[];
  // A value per step for some of this drum's settings (docs/DRUM_AUTOMATION_PLAN.md), by setting
  // (volume, tone, extra, tune, pan, delaySend, reverbSend), null for a step that has none. A hit on
  // a step with a value plays with it in place of the drum's own. Absent means none.
  stepAutomation?: Automation;
  // Which of those settings glide from step to step instead of being held. Absent means none.
  stepAutomationRamps?: string[];
  settings: DrumSettings;
  muted?: boolean;
  solo?: boolean;
  // an imported sample this lane plays instead of its synthesized voice
  sampleId?: string;
}

// The eight drums always; an added row only once it has been added.
export type DrumState = Record<DrumInstrument, DrumTrack> & Partial<Record<ExtraDrum, DrumTrack>>;

// The step data of one drum lane, without the kit's sound settings.
export interface DrumLanePattern {
  steps: boolean[];
  stepVelocities?: number[];
  stepProbabilities?: number[];
  stepRatchets?: number[];
  stepAutomation?: Automation;
  stepAutomationRamps?: string[];
}

// The drive's ways of clipping besides its own smooth one: soft and lopsided, hard, and extreme.
export type DriveKind = 'overdrive' | 'distortion' | 'fuzz';
export const DRIVE_KINDS: DriveKind[] = ['overdrive', 'distortion', 'fuzz'];

export type TimeSignature = '4/4' | '3/4' | '6/8' | '5/4' | '7/8' | '12/8';

// One bar of the whole arrangement: every synth lane's notes and the drum grid. Sounds,
// tempo and effects are not part of a scene; they belong to the project.
export interface Scene {
  id: string;
  name: string;
  // the name of the colour the scene is marked with in the scene strip and the song. Absent
  // means none, as every scene was before scenes had colours.
  color?: string;
  // how long a bar of this scene is and where its beats fall, for every lane and the drum grid.
  // Absent means 4/4, as every scene was before there was a choice.
  signature?: TimeSignature;
  // how fast this scene plays, in beats a minute, so a song can slow for its break. Absent means the
  // project's tempo, as every scene had before there was a choice.
  tempo?: number;
  // the tempo the scene reaches on its last sixteenth, moving to it in even steps from `tempo` (or the
  // project's) on its first (docs/PROJECT_AUTOMATION_PLAN.md, stage 5). Absent means one tempo throughout.
  tempoTo?: number;
  // only on a bar cut by sceneBar from a scene whose tempo moves: which bar of the pass it is, and of how many
  rampBar?: [number, number];
  // steps per synth lane id; a missing lane is silent in this scene
  lanes: Record<number, SequencerStep[]>;
  // an added row is absent in a scene saved before it was added, and silent there
  drums: Record<DrumInstrument, DrumLanePattern> & Partial<Record<ExtraDrum, DrumLanePattern>>;
  // bars per synth lane id, for lanes longer than one bar
  laneBars?: Record<number, number>;
  // automation per synth lane id, for lanes that have any
  laneAutomation?: Record<number, Automation>;
  // which of each lane's automated parameters glide between steps (see Pattern.automationRamps)
  laneAutomationRamps?: Record<number, string[]>;
  // the shared effects' automation in this scene (docs/PROJECT_AUTOMATION_PLAN.md): for each automated
  // knob, a value for every sixteenth of the scene or null. Absent means none, as every scene was before.
  fxAutomation?: Automation;
  // which of the effects knobs glide between steps; absent means none
  fxAutomationRamps?: string[];
  // each guest instrument's settings in this scene, by guest id. Opaque to Discobot.
  guests?: Record<string, unknown>;
  // each guest's level and mute in this scene, by guest id
  guestMix?: Record<string, { volume: number; muted: boolean }>;
  // which synth lanes and drum lanes are muted or soloed in this scene. A scene saved before
  // mutes were kept per scene has none, and plays with whatever the project has at the time.
  mutes?: SceneMutes;
  // each lane's loop (Pattern.loop), for lanes that have one
  laneLoops?: Record<number, number>;
  // a lane's part shared with other scenes, by synth lane id: scenes with the same id for a lane have the same
  // part for it (its steps, length, automation and loop), kept so when the open scene is committed
  links?: Record<number, string>;
  // a lane's own sound in this scene, by synth lane id (docs/SCENE_SOUNDS_PLAN.md). A lane without
  // one plays its shared sound here, as every lane did before a scene could have its own.
  sounds?: Record<number, LaneSound>;
}

// A lane's instrument: the voice, the model and its macros, and the preset last loaded. A scene's
// own copy is played with the lane's level, pan, sends and duck, never its own (`CHANNEL_KEYS`).
export interface LaneSound {
  synthParams: SynthParameters;
  synthModelId: SynthModelId;
  synthModelParams: SynthModelParams;
  preset?: string;
}

export interface MuteFlags { muted: boolean; solo: boolean }
export interface SceneMutes {
  lanes?: Record<number, MuteFlags>;
  drums?: Partial<Record<DrumRow, MuteFlags>>;
  // the whole kit's own (services/kitMix.ts); absent while it is neither muted nor soloed
  kit?: MuteFlags;
}

// The order scenes play in when the transport is in song mode.
export interface Song {
  entries: Array<{ sceneId: string; repeats: number }>;
  loop: boolean;
}

export interface Sample {
  id: string;
  name: string;
  buffer: AudioBuffer | null;
  url?: string;
}

export interface AudioExportOptions {
  format: 'wav' | 'mp3';
  duration: number;
  pattern?: Pattern;
}

/**
 * UI-specific types for pattern persistence
 */
export interface SavedPatternInfo {
  id: string;
  name: string;
  updatedAt: number;
}

export interface SavedSynthData {
  id: number;
  steps: SequencerStep[];
  synthParams: SynthParameters;
  synthModelId?: SynthModelId;
  synthModelParams?: SynthModelParams;
  muted?: boolean;
  solo?: boolean;
  octaveShift?: number;
  keyboardMode?: 'keyboard' | 'piano-roll';
}

export interface SavedPatternFull {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  steps: SequencerStep[];
  synthParams: SynthParameters;
  synthModelId?: SynthModelId;
  synthModelParams?: SynthModelParams;
  tempo: number;
  drumState: DrumState;
  drumMasterVolume?: number;
  drumKitId?: DrumKitId;
  drumFx?: {
    sends: FxSendLevels;
    returnLevel: number;
  };
  effectsLoop?: EffectsLoopState;
  synths?: SavedSynthData[];
  drumSwing?: number;
  scenes?: Scene[];
  song?: Song;
  currentSceneId?: string;
}
