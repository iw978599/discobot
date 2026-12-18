import type { Automation } from '../types';
import { barTicks as transportBarTicks } from '../services/patternLength';
import { tempoAtTick } from '../services/tempoRamp';
import { CymbalType, DrumInstrument, DrumRow, DrumSettings, DrumState, ExtraDrum, Pattern, PercType, SequencerStep } from '../types';
import { EXTRA_DRUMS } from '@discobot/engine';
import { expandDrumStep, seededRandom, swingLate } from '../services/drumScheduling';
import { hitSettings } from '../services/drumAutomation';
import { swingSteps, type SwingGrid } from '../services/grooves';
import { automationControlChanges, songControlChanges, withoutKeys } from '../services/automationMidi';
import { laneEnvelopeKeys, type SongAutomation } from '../services/songAutomation';
import { barSteps, beatStarts, signatureFraction, timeSignature } from '../services/patternLength';

interface MidiSynthLane {
  id: number;
  pattern: Pattern;
  muted?: boolean;
  solo?: boolean;
  // swung by the drums' swing
  swing?: boolean;
}

interface MidiExportPayload {
  tempo: number;
  synthLanes: MidiSynthLane[];
  drumState: DrumState;
  drumSwing?: number;
  drumSwingGrid?: SwingGrid;
  drumMasterVolume?: number;
  // The time signature of the one bar that is written when there are no `bars`. Absent means 4/4.
  signature?: unknown;
  // A whole song, one entry per bar. When present, each lane's own pattern and
  // `drumState` above are ignored for notes and these are written end to end instead. Each bar
  // is as long as its own time signature makes it.
  bars?: Array<{ name: string; lanes: Record<number, SequencerStep[]>; drumState: DrumState; signature?: unknown; tempo?: number;
    // a tempo that moves through the bar's scene, and which bar of the pass this is (sceneBar)
    tempoTo?: number; rampBar?: [number, number];
    // each lane's automation in the bar, and which of its parameters glide (written as controller messages)
    laneAutomation?: Record<number, Automation>; laneAutomationRamps?: Record<number, string[]> }>;
  // The song's envelopes, written as controller messages on each lane's channel; only a song's own `bars` use them.
  songAutomation?: SongAutomation;
}

interface MidiEvent {
  tick: number;
  data: number[];
}

const PPQ = 480;
const TICKS_PER_STEP = PPQ / 4;
// The tick each bar starts on, and how many ticks it lasts: a bar is its time signature's steps long.
const barTicks = (signatures: unknown[]) => {
  let tick = 0;
  return signatures.map(signature => { const bar = { start: tick, length: barSteps(signature) * TICKS_PER_STEP }; tick += bar.length; return bar; });
};
type BarTicks = ReturnType<typeof barTicks>;
const DEFAULT_SYNTH_VELOCITY = 96;
const DRUM_CHANNEL = 9;

export const DRUM_NOTE_MAP: Record<DrumInstrument, number> = {
  kick: 36,
  snare: 38,
  openHH: 46,
  closedHH: 42,
  ride: 50,
  crash: 49,
  snare2: 45,
  clap: 39,
};

// The General MIDI note an added row is written on (docs/DRUM_ROWS_PLAN.md): its recording's own
// where General MIDI has one, and otherwise a percussion note of its own that none of the eight uses.
const PERC_NOTES: Record<PercType, number> = { tambourine: 54, shaker: 82, cowbell: 56, sidestick: 37, conga: 63, bongo: 60 };
const CYMBAL_NOTES: Record<CymbalType, number> = { crash: 49, ride: 51, bell: 53, splash: 55 };
const ADDED_NOTES: Record<ExtraDrum, number> = { extra1: 64, extra2: 65, extra3: 66, extra4: 67, extra5: 68, extra6: 69, extra7: 70, extra8: 71 };
export function drumRowNote(row: DrumRow, settings?: Pick<DrumSettings, 'percType' | 'cymbalType'>): number {
  if (row in DRUM_NOTE_MAP) return DRUM_NOTE_MAP[row as DrumInstrument];
  if (settings?.percType && settings.percType in PERC_NOTES) return PERC_NOTES[settings.percType];
  if (settings?.cymbalType && settings.cymbalType in CYMBAL_NOTES) return CYMBAL_NOTES[settings.cymbalType];
  return ADDED_NOTES[row as ExtraDrum];
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function encodeVlq(value: number): number[] {
  let buffer = value & 0x7f;
  const bytes: number[] = [];
  while ((value >>= 7) > 0) {
    buffer <<= 8;
    buffer |= (value & 0x7f) | 0x80;
  }
  while (true) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return bytes;
}

function writeU16(value: number): number[] {
  return [(value >> 8) & 0xff, value & 0xff];
}

function writeU32(value: number): number[] {
  return [(value >> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

function textMetaEvent(tick: number, text: string): MidiEvent {
  const encoder = new TextEncoder();
  const payload = Array.from(encoder.encode(text));
  return { tick, data: [0xff, 0x03, ...encodeVlq(payload.length), ...payload] };
}

const midiNoteToName = (midi: number): string => {
  const note = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${note}${octave}`;
};

export const noteNameToMidi = (note: string): number | null => {
  const normalized = note.trim().toUpperCase();
  const match = normalized.match(/^([A-G])(#?)(-?\d+)$/);
  if (!match) return null;
  const [, letter, sharp, octaveRaw] = match;
  const base = `${letter}${sharp}`;
  const semitone = NOTE_NAMES.indexOf(base);
  if (semitone < 0) return null;
  const octave = Number.parseInt(octaveRaw, 10);
  if (!Number.isFinite(octave)) return null;
  const midi = (octave + 1) * 12 + semitone;
  if (midi < 0 || midi > 127) return null;
  return midi;
};

function sortEvents(a: MidiEvent, b: MidiEvent): number {
  if (a.tick !== b.tick) return a.tick - b.tick;
  const aIsOff = (a.data[0] & 0xf0) === 0x80 || ((a.data[0] & 0xf0) === 0x90 && a.data[2] === 0);
  const bIsOff = (b.data[0] & 0xf0) === 0x80 || ((b.data[0] & 0xf0) === 0x90 && b.data[2] === 0);
  if (aIsOff === bIsOff) return 0;
  return aIsOff ? -1 : 1;
}

function encodeTrack(events: MidiEvent[]): number[] {
  const sorted = [...events].sort(sortEvents);
  let lastTick = 0;
  const out: number[] = [];
  for (const event of sorted) {
    const delta = Math.max(0, event.tick - lastTick);
    out.push(...encodeVlq(delta), ...event.data);
    lastTick = event.tick;
  }
  out.push(0x00, 0xff, 0x2f, 0x00);
  return out;
}

function makeTrackChunk(encodedTrack: number[]): number[] {
  return [
    0x4d, 0x54, 0x72, 0x6b,
    ...writeU32(encodedTrack.length),
    ...encodedTrack,
  ];
}

function clampVelocity(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(1, Math.min(127, Math.round(value)));
}

// A marker (meta event 6) is what a DAW shows as a named point on its timeline.
function markerEvent(tick: number, text: string): MidiEvent {
  const payload = Array.from(new TextEncoder().encode(text));
  return { tick, data: [0xff, 0x06, ...encodeVlq(payload.length), ...payload] };
}

// A time signature (meta event 0x58): the numerator, the denominator as a power of two, how many
// MIDI clocks a metronome click is, and 32nd notes to a quarter. The click is the signature's
// beat: a quarter note is 24 clocks, a dotted quarter 36, and 7/8 is given its eighth, 12.
function signatureEvent(tick: number, signature: unknown): MidiEvent {
  const { numerator, denominator } = signatureFraction(signature), beats = beatStarts(signature);
  const click = denominator === 4 ? 24 : barSteps(signature) / beats.length === 6 ? 36 : 12;
  return { tick, data: [0xff, 0x58, 0x04, numerator, Math.log2(denominator), click, 8] };
}

function tempoEvent(tick: number, tempo: number): MidiEvent {
  const safeTempo = Math.max(20, Math.min(400, Math.round(tempo)));
  const mpqn = Math.round(60000000 / safeTempo);
  return { tick, data: [0xff, 0x51, 0x03, (mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff] };
}

// `tempos` are the changes after the start, where a scene with a tempo of its own begins (roadmap 17).
function buildTempoTrack(tempo: number, markers: MidiEvent[] = [], signatures: MidiEvent[] = [signatureEvent(0, undefined)], tempos: MidiEvent[] = []): number[] {
  const events: MidiEvent[] = [
    textMetaEvent(0, 'Discobot MIDI Export'),
    tempoEvent(0, tempo),
    ...signatures,
    ...tempos,
    ...markers,
  ];
  return makeTrackChunk(encodeTrack(events));
}

// `bars` is the lane's steps for each bar in turn.
function buildSynthTrack(id: number, bars: SequencerStep[][], channel: number, times: BarTicks, swing = 0, grid: SwingGrid = 16, automation: Array<{ automation?: Automation; ramps?: readonly string[] }> = [], extra: Array<{ tick: number; data: number[] }> = []): number[] {
  // Controller messages come before the notes, so at one tick a note starts on the step's value.
  const events: MidiEvent[] = [textMetaEvent(0, `Synth ${id}`), ...automationControlChanges(channel, bars.map((steps, bar) => ({ steps: steps.length, ...times[bar], ...automation[bar] }))), ...extra];
  const random = seededRandom(2);
  bars.forEach((steps, bar) => {
    const ticksPerStep = times[bar].length / Math.max(1, steps.length);
    for (let stepIndex = 0; stepIndex < steps.length; stepIndex += 1) {
      const step = steps[stepIndex];
      if (!step.active || !step.note || step.velocity <= 0) continue;
      const probability = step.probability ?? 1;
      if (probability < 1 && random() >= probability) continue;
      const repeats = Math.max(1, Math.min(4, Math.round(step.ratchet ?? 1)));
      const spanTicks = ticksPerStep * (step.length ?? 1) / repeats;
      for (let repeat = 0; repeat < repeats; repeat += 1)
      for (const [at, name] of [...new Set([step.note, ...(step.notes ?? [])])].entries()) {
      const midiNote = noteNameToMidi(name);
      if (midiNote === null) continue;
      // A note of a chord can have a length of its own. Repeats share out the step's whole length.
      const own = step.lengths?.[at];
      const noteTicks = repeats === 1 && own !== undefined && own >= 1 ? ticksPerStep * Math.min(own, step.length ?? 1) : spanTicks;
      const late = swingLate(stepIndex * ticksPerStep, TICKS_PER_STEP, swing, grid);
      // A strummed chord: each note that much after the one below it, all ending together.
      const strum = Math.max(0, Math.min(0.5, step.strum ?? 0)) * ticksPerStep * at;
      const tick = times[bar].start + Math.round((stepIndex + Math.max(0, Math.min(0.95, step.offset ?? 0))) * ticksPerStep + repeat * spanTicks + late + strum);
      const velocity = clampVelocity(step.velocity * 127, DEFAULT_SYNTH_VELOCITY);
      const noteOnStatus = 0x90 | (channel & 0x0f);
      const noteOffStatus = 0x80 | (channel & 0x0f);
      events.push({ tick, data: [noteOnStatus, midiNote, velocity] });
      events.push({ tick: tick + Math.max(1, Math.round(noteTicks - strum - ticksPerStep * 0.08 / repeats)), data: [noteOffStatus, midiNote, 0] });
      }
    }
  });
  return makeTrackChunk(encodeTrack(events));
}

function buildDrumTrack(bars: DrumState[], swing = 0, masterVolume = 1, times: BarTicks, grid: SwingGrid = 16): number[] {
  const events: MidiEvent[] = [textMetaEvent(0, 'Drums (GM ch10)')];
  const random = seededRandom(1);
  bars.forEach((drumState, bar) => {
  const hasSolo = Object.values(drumState).some(track => track.solo);
  // The eight in the order they always were, then the added rows.
  const rows = [
    ...Object.entries(DRUM_NOTE_MAP) as Array<[DrumRow, number]>,
    ...EXTRA_DRUMS.flatMap((row): Array<[DrumRow, number]> => (drumState[row] ? [[row, drumRowNote(row, drumState[row]!.settings)]] : [])),
  ];
  for (const [instrument, note] of rows) {
    const track = drumState[instrument];
    if (!track || track.muted || (hasSolo && !track.solo) || masterVolume <= 0) continue;
    for (let stepIndex = 0; stepIndex < track.steps.length; stepIndex += 1) {
      const { volume } = hitSettings(track, stepIndex);
      if (volume <= 0) continue;
      const offsets = expandDrumStep(track, stepIndex, random);
      const stepVelocity = track.stepVelocities?.[stepIndex] ?? 1;
      const velocity = clampVelocity(volume * stepVelocity * masterVolume * 127, 100);
      const length = Math.max(1, Math.round(TICKS_PER_STEP * 0.5 / offsets.length));
      for (const offset of offsets) {
        const tick = times[bar].start + Math.round((stepIndex + swingSteps(stepIndex, swing, grid) + offset) * TICKS_PER_STEP);
        events.push({ tick, data: [0x90 | DRUM_CHANNEL, note, velocity] });
        events.push({ tick: tick + length, data: [0x80 | DRUM_CHANNEL, note, 0] });
      }
    }
  }
  });
  return makeTrackChunk(encodeTrack(events));
}

export function createMidiFile(payload: MidiExportPayload): Uint8Array {
  const hasSolo = payload.synthLanes.some(lane => lane.solo);
  const laneBars = (lane: MidiSynthLane) => payload.bars ? payload.bars.map(bar => bar.lanes[lane.id] ?? []) : [lane.pattern.steps];
  const activeSynths = payload.synthLanes.filter((lane) => !lane.muted && (!hasSolo || lane.solo)
    && laneBars(lane).some(steps => steps.some((step) => step.active && Boolean(step.note))));
  const signatures = payload.bars ? payload.bars.map(bar => timeSignature(bar.signature)) : [timeSignature(payload.signature)];
  const times = barTicks(signatures);
  // One marker where each section starts, so the song's structure shows up in a DAW.
  const markers = (payload.bars ?? []).flatMap((bar, index, bars) => (
    index === 0 || bars[index - 1].name !== bar.name ? [markerEvent(times[index].start, bar.name)] : []
  ));
  // The time signature at the start, and again wherever the song changes it.
  const changes = signatures.flatMap((signature, index) => (index === 0 || signatures[index - 1] !== signature ? [signatureEvent(times[index]?.start ?? 0, signature)] : []));
  // The tempo at the start, and again wherever a scene plays at another.
  // A scene whose tempo moves as it plays has one wherever it moves, each sixteenth (tempoRamp.ts).
  const tempos = payload.bars ? payload.bars.flatMap((bar, index) => {
    if (!bar.rampBar || bar.tempoTo === undefined) return [{ tick: times[index].start, tempo: bar.tempo ?? payload.tempo }];
    const perBar = transportBarTicks(bar.signature), sixteenths = perBar / 2, each = times[index].length / sixteenths, [at, of] = bar.rampBar;
    return Array.from({ length: sixteenths }, (_, step) => ({ tick: times[index].start + Math.round(step * each), tempo: tempoAtTick(bar, payload.tempo, at * perBar + step * 2, of * perBar) }));
  }) : [{ tick: 0, tempo: payload.tempo }];
  const tempoChanges = tempos.flatMap((mark, index) => (index > 0 && tempoEvent(0, mark.tempo).data.join() !== tempoEvent(0, tempos[index - 1].tempo).data.join() ? [tempoEvent(mark.tick, mark.tempo)] : []));
  const trackChunks: number[][] = [buildTempoTrack(tempos[0].tempo, markers, changes.length ? changes : undefined, tempoChanges)];

  const nonDrumChannels = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];
  activeSynths.forEach((lane, index) => {
    const channel = nonDrumChannels[index % nonDrumChannels.length];
    const automation = payload.bars ? payload.bars.map(bar => ({ automation: bar.laneAutomation?.[lane.id], ramps: bar.laneAutomationRamps?.[lane.id] })) : [{ automation: lane.pattern.automation, ramps: lane.pattern.automationRamps }];
    // A song's envelope replaces the scenes' automation of its parameter, so that one is left out of the file.
    const envelopes = payload.bars ? payload.songAutomation : undefined, enveloped = laneEnvelopeKeys(envelopes, lane.id);
    const own = enveloped.length ? automation.map(bar => ({ ...bar, automation: withoutKeys(bar.automation, enveloped) })) : automation;
    const song = payload.bars && envelopes ? songControlChanges(channel, lane.id, envelopes, payload.bars.map(bar => bar.signature), times) : [];
    trackChunks.push(buildSynthTrack(lane.id, laneBars(lane), channel, times, lane.swing ? payload.drumSwing ?? 0 : 0, payload.drumSwingGrid, own, song));
  });

  trackChunks.push(buildDrumTrack(payload.bars ? payload.bars.map(bar => bar.drumState) : [payload.drumState], payload.drumSwing, payload.drumMasterVolume, times, payload.drumSwingGrid));

  const header = [
    0x4d, 0x54, 0x68, 0x64,
    ...writeU32(6),
    ...writeU16(1),
    ...writeU16(trackChunks.length),
    ...writeU16(PPQ),
  ];

  const bytes = new Uint8Array(header.length + trackChunks.reduce((sum, t) => sum + t.length, 0));
  bytes.set(header, 0);
  let offset = header.length;
  for (const chunk of trackChunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export function downloadMidiFile(payload: MidiExportPayload, fileName: string): void {
  const bytes = createMidiFile(payload);
  const stableBytes = new Uint8Array(Array.from(bytes));
  const blob = new Blob([stableBytes], { type: 'audio/midi' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function transposeNote(note: string, semitones: number): string | null {
  const midi = noteNameToMidi(note);
  if (midi === null) return null;
  const shifted = midi + semitones;
  if (shifted < 0 || shifted > 127) return null;
  return midiNoteToName(shifted);
}
