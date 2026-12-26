// Notes played and recorded: from the on-screen keys, the computer keyboard and MIDI devices,
// with the arpeggiator, record timing, held lengths, Learn, pads and each device's place. Split out
// of useStudio.tsx.
import { drumHeard, laneHeard } from '../services/unitActivity';
import { useCallback, useEffect, useRef } from 'react';
import { scaleLock, toScale } from '../services/scaleLock';
import { liveJam } from '../services/liveSession';
import { MidiMessage, MidiSource } from '../hooks/useMidiInput';
import { localService } from '../services/localService';
import { DRUMS_PART, lanePart } from '../services/lockedParts';
import { barTicks, stepsPerBar } from '../services/patternLength';
import { playhead } from '../services/playhead';
import { stepNotes, withStepLength, withStepNotes } from '../services/noteScheduling';
import { drumForNote, storePads, withPad } from '../services/midiDrums';
import { destinationFor, destinationLane, storeMidiDestinations, withDestination, type MidiDestination } from '../services/midiDevices';
import { partOfChannel, type MidiPart } from '../services/midiChannels';
import { recordPosition } from '../services/recordTiming';
import { storeMidiTies, tieFor, withTie } from '../services/midiTies';
import { type LiveArpLane } from '../services/liveArp';
import { useComputerKeyboard } from '../hooks/useComputerKeyboard';
import { CHORD_WINDOW_MS, midiNoteToName } from './studioState';
import type { StudioCore } from './useStudioCore';
import { midiOut, type PlayedNote } from '../services/midiOutput';
import type { DrumSettings } from '../types';
import { createClockFollower } from '../services/midiClockFollow';
import { MidiSustain, SUSTAIN_PEDAL, pedalDown } from '../services/midiSustain';

// A note or a pad played by hand goes to the others in a live session and, when sending them is
// on, to the MIDI output.
const played = (event: PlayedNote, settings?: DrumSettings) => {
  liveJam.send(event);
  midiOut.played(event, settings);
};

// What this part of the studio uses from the rest of it.
export interface StudioNotesNeeds {
  arpLane: (synthId: number) => LiveArpLane;
  handleOctaveShift: (synthId: number, direction: "up" | "down") => void;
}

export function useStudioNotes(core: StudioCore, needs: StudioNotesNeeds) {
  const { kitMixRef, engine, synthsRef, setSynths, quantizeRef, transportRef, signatureOfRef, currentSceneIdRef, recordHeldRef, midiChordRef, recordingRef, synthAudio, liveArpRef, browserMutedRef, effectsLoopRef, globalTempo, synths, selectedSynthId, liveLanesRef, midiHeldRef, midiDestinationsRef, setMidiDestinations, midiInChannelsRef, selectedSynthIdRef, midiLearnRef, setMidiTies, setMidiLearn, midiTiesRef, applyParamTargetRef, midiPadLearnRef, midiPadsRef, setMidiPads, setMidiPadLearn, drumStateRef, drumAudio, midiModeRef, globalTempoRef, midiFollowClockRef, externalTempoRef, setExternalTempo, handleGlobalPlayStopRef } = core;
  const clockFollowerRef = useRef(createClockFollower());
  // Each controller's sustain pedal, and the keys it is keeping sounding (midiHeldRef's keys).
  const sustainRef = useRef(new MidiSustain());
  const { arpLane, handleOctaveShift } = needs;
  // Writes a note to a step. `add` joins it to the chord already there instead of replacing it.
  const upsertStepNote = useCallback(async (synthId: number, stepIndex: number, note: string, velocity: number, add = false, offset?: number, select = true) => {
    const synth = synthsRef.current.find(s => s.id === synthId);
    // A lane someone else has locked in a live session is still played, and nothing is written on it.
    if (!synth?.pattern || localService.lockedBy(lanePart(synthId))) return;

    const boundedVelocity = Math.max(0, Math.min(1, velocity));
    const updatedPattern = {
      ...synth.pattern,
      steps: synth.pattern.steps.map((step, idx) => (
        idx === stepIndex
          // A recorded note brings how late it was played; a note joining a chord starts where the chord does.
          ? withStepNotes({ ...step, velocity: boundedVelocity, ...(offset !== undefined && !add ? { offset } : {}) }, add ? [...stepNotes(step), note] : [note])
          : step
      )),
    };

    // A note put on a chosen step selects it and moves the step pointer on. A recorded note does
    // neither: left selected, its step would take the next key played and lose what was recorded.
    if (select) setSynths(prev => prev.map(s => {
      if (s.id !== synthId) return s;
      const nextPointer = (stepIndex + 1) % updatedPattern.steps.length;
      return { ...s, selectedStep: stepIndex, stepRecordPointer: nextPointer };
    }));
    // The next note's undo entry holds this one, as with a painted cell.
    localService.writePattern(synthId, synth.pattern.id, updatedPattern);
  }, []);
  // Where a note played now on this lane is recorded: the step the player is hearing, moved
  // towards the nearest step by the quantize strength. Null when the transport is not running, or
  // is still counting in.
  const recordedStep = useCallback((synthId: number, strength = quantizeRef.current): { step: number; offset: number } | null => {
    const transport = transportRef.current;
    const pattern = synthsRef.current.find(s => s.id === synthId)?.pattern;
    if (!transport?.running || !pattern || pattern.steps.length === 0 || playhead.get(synthId) < 0) return null;
    const context = engine.getContext();
    const signature = signatureOfRef.current(currentSceneIdRef.current);
    const perBar = stepsPerBar(pattern.steps.length, pattern.bars, signature);
    return recordPosition({
      // What is heard now left the clock a moment ago.
      heardTicks: transport.ticksAt(context.currentTime - (context.outputLatency || 0)),
      scheduledTicks: transport.scheduledTicks, playheadStep: playhead.get(synthId),
      ticksPerStep: barTicks(signature) / perBar, steps: pattern.steps.length, strength,
    });
  }, []);
  // Where the player is on the transport's clock, in ticks, and how many ticks a step of a lane is.
  const heardTicks = (): number | null => {
    const transport = transportRef.current;
    if (!transport) return null;
    const context = engine.getContext();
    return transport.ticksAt(context.currentTime - (context.outputLatency || 0));
  };
  const ticksPerStepOf = (synthId: number): number | null => {
    const pattern = synthsRef.current.find(s => s.id === synthId)?.pattern;
    if (!pattern || pattern.steps.length === 0) return null;
    const signature = signatureOfRef.current(currentSceneIdRef.current);
    return barTicks(signature) / stepsPerBar(pattern.steps.length, pattern.bars, signature);
  };
  const endRecordedHold = (synthId: number, note: string, write: boolean) => {
    const key = `${synthId}
${note}`, held = recordHeldRef.current.get(key);
    if (!held) return;
    recordHeldRef.current.delete(key);
    const now = heardTicks(), each = ticksPerStepOf(synthId), synth = synthsRef.current.find(s => s.id === synthId);
    const pattern = synth?.pattern, step = pattern?.steps[held.step];
    if (write && now !== null && each && pattern && step && stepNotes(step).includes(note)) {
      const length = Math.min(pattern.steps.length - held.step, Math.max(1, Math.round((now - held.ticks) / each)));
      if (length !== (step.length ?? 1)) {
        localService.writePattern(synthId, pattern.id, { ...pattern, steps: pattern.steps.map((entry, index) => (index === held.step ? withStepLength(entry, length, note) : entry)) });
      }
    }
    if (![...recordHeldRef.current.values()].some(entry => entry.synthId === synthId)) localService.holdUndo(`record:${synthId}`, false);
  };
  const endRecordedHolds = () => { for (const held of [...recordHeldRef.current.values()]) endRecordedHold(held.synthId, held.note, true); };
  // A note recorded from the keys: one played with another, within a moment, joins its chord.
  const recordNote = useCallback((synthId: number, note: string, velocity: number): boolean => {
    if (localService.lockedBy(lanePart(synthId))) return false;
    const now = performance.now(), chord = midiChordRef.current;
    const joins = chord !== null && chord.synthId === synthId && now - chord.at < CHORD_WINDOW_MS;
    const at = joins ? { step: chord.stepIndex, offset: 0 } : recordedStep(synthId);
    if (!at) return false;
    const ticks = heardTicks();
    if (ticks !== null) {
      localService.holdUndo(`record:${synthId}`, true);
      recordHeldRef.current.set(`${synthId}
${note}`, { synthId, note, step: at.step, ticks });
    }
    midiChordRef.current = { synthId, stepIndex: at.step, at: now };
    void upsertStepNote(synthId, at.step, note, velocity, joins, at.offset, false);
    return true;
  }, [recordedStep, upsertStepNote]);
  // The scale lock (scaleLock.ts): a key played by hand sounds as the nearest note of the key and
  // scale. What a key became is kept until it is let go, so a lock changed meanwhile leaves no note held.
  const lockedKeysRef = useRef(new Map<string, string>());
  const toLock = (note: string) => { const lock = scaleLock.get(); return lock.locked ? toScale(note, lock) : note; };
  const handleNotePlay = useCallback(async (synthId: number, pressed: string) => {
    const note = toLock(pressed);
    lockedKeysRef.current.set(`${synthId}:${pressed}`, note);
    const synth = synthsRef.current.find(s => s.id === synthId);
    if (!synth?.synthParams) return;
    if (!laneHeard(synthsRef.current, synthId, kitMixRef.current)) return;
    played({ kind: 'note', lane: synthId, note, velocity: 1, on: true });
    // Recording: the note goes where it was played in the bar, not on the selected step. It is
    // taken before the sound starts, so starting audio cannot make it late.
    const recorded = recordingRef.current && synth.isPlaying && recordNote(synthId, note, 1);

    await synthAudio.ensureAudioReady();
    if (synth.synthParams.arpeggiator.enabled) {
      liveArpRef.current!.press(synthId, note, 1, arpLane(synthId));
    } else {
      await synthAudio.playNote(note, synth.synthParams, undefined, 1, browserMutedRef.current, effectsLoopRef.current, globalTempo, synthId);
    }

    // Starting audio can take a moment the first time; use the pattern as it is now, not as it
    // was when the key went down, or a quick second note would undo the first.
    const step = synth.selectedStep;
    const pattern = synthsRef.current.find(s => s.id === synthId)?.pattern;
    if (recorded || step === null || !pattern || localService.lockedBy(lanePart(synthId))) return;

    const updated = {
      ...pattern,
      steps: pattern.steps.map((s, i) => i === step ? { ...s, note, active: true } : s),
    };

    localService.writePattern(synthId, pattern.id, updated);
  }, [synthAudio, globalTempo, recordNote]);
  const handleNoteRelease = useCallback(async (synthId: number, released: string) => {
    const key = `${synthId}:${released}`, note = lockedKeysRef.current.get(key) ?? released;
    lockedKeysRef.current.delete(key);
    const synthParams = synthsRef.current.find(s => s.id === synthId)?.synthParams;
    if (!synthParams) return;
    endRecordedHold(synthId, note, true);
    played({ kind: 'note', lane: synthId, note, velocity: 0, on: false });
    liveArpRef.current!.release(synthId, note);
    synthAudio.stopNote(note, synthParams, synthId);
  }, [synthAudio]);
  const keyboardSynth = synths.find(s => s.id === selectedSynthId);
  const computerKeyNotes = useComputerKeyboard({
    target: keyboardSynth
      ? { synthId: keyboardSynth.id, octaveShift: keyboardSynth.octaveShift, hold: Boolean(keyboardSynth.synthParams?.hold) }
      : null,
    resetKey: keyboardSynth
      ? `${keyboardSynth.id}:${keyboardSynth.octaveShift}:${keyboardSynth.forceReleaseSignal}:${Boolean(keyboardSynth.synthParams?.hold)}`
      : '',
    onNoteDown: (synthId, note) => { void handleNotePlay(synthId, note); },
    onNoteUp: (synthId, note) => { void handleNoteRelease(synthId, note); },
    onOctave: handleOctaveShift,
  });
  const releaseLiveGestures = useCallback((device: string) => {
    const synthId = liveLanesRef.current.get(device);
    if (synthId === undefined) return;
    liveLanesRef.current.delete(device);
    synthAudio.setLive(synthId, { bend: 0, wheel: 0, pressure: 0 });
  }, [synthAudio]);
  const handleMidiDestinationChange = useCallback((device: string, place: MidiDestination) => {
    releaseLiveGestures(device);
    midiHeldRef.current.forEach((held, key) => {
      if (held.device !== device) return;
      midiHeldRef.current.delete(key);
      void handleNoteRelease(held.synthId, held.note);
    });
    const next = withDestination(midiDestinationsRef.current, device, place);
    midiDestinationsRef.current = next;
    storeMidiDestinations(next);
    setMidiDestinations(next);
  }, [handleNoteRelease, releaseLiveGestures]);
  const handleMidiMessage = useCallback((message: MidiMessage, source: MidiSource) => {
    // Lets go of a note held under a key, on the lane that took its note-on.
    const letGo = (heldKey: string) => {
      const held = midiHeldRef.current.get(heldKey);
      if (!held) return;
      midiHeldRef.current.delete(heldKey);
      void handleNoteRelease(held.synthId, held.note);
    };
    if (message.type === 'noteOff') {
      // Release on the lane that took the note-on, even if the channel, the target or the device's
      // place changed since. A pad's note-off means nothing: no lane holds it. With the device's
      // sustain pedal down the note keeps sounding until the pedal comes up.
      const heldKey = `${source.id}\n${message.channel}:${message.note}`;
      if (!midiHeldRef.current.has(heldKey) || sustainRef.current.keep(source.id, heldKey)) return;
      letGo(heldKey);
      return;
    }
    if (message.type === 'deviceGone') {
      releaseLiveGestures(source.name);
      sustainRef.current.forget(source.id).forEach(letGo);
      return;
    }
    const place = destinationFor(midiDestinationsRef.current, source.name);
    if (place === 'off') return;
    // Another device's clock, while following it: its pulses set the tempo, and its start and stop
    // play and stop the music. Continue starts from the beginning: there is no place to go on from.
    if (message.type === 'clock' || message.type === 'start' || message.type === 'continue' || message.type === 'stop') {
      if (!midiFollowClockRef.current) return;
      if (message.type === 'clock') {
        const bpm = clockFollowerRef.current.pulse(message.at);
        if (bpm !== null && Math.abs(bpm - (externalTempoRef.current ?? 0)) >= 0.2) {
          externalTempoRef.current = bpm;
          setExternalTempo(bpm);
        }
        return;
      }
      clockFollowerRef.current.reset();
      const playing = synthsRef.current.some(synth => synth.isPlaying);
      if (message.type === 'stop' ? playing : !playing) void handleGlobalPlayStopRef.current();
      return;
    }
    // For a device sent by channel, the part the message's channel plays: a channel no part hears
    // plays nothing here (with Thru on it has gone straight on to the outputs).
    const part: MidiPart | null = place === 'default' ? partOfChannel(midiInChannelsRef.current, message.channel) : null;
    // The lane id a part or a place names, or null for the drums and nothing.
    const laneOf = (): number | null => {
      if (place === 'drums') return null;
      if (place === 'default') return part === null || part === 'drums' ? null : part === 'open' ? selectedSynthIdRef.current : part;
      return place === 'open' ? selectedSynthIdRef.current : destinationLane(place);
    };
    // The lane a device's notes would go to, for its pitch bend and mod wheel; the drums and a lane the project lacks have none.
    const liveLane = (): number | null => {
      const id = laneOf();
      return id === null ? null : synthsRef.current.find(s => s.id === id)?.id ?? null;
    };
    const gesture = (live: { bend?: number; wheel?: number; pressure?: number }) => {
      const synthId = liveLane();
      if (synthId === null) return;
      const before = liveLanesRef.current.get(source.name);
      if (before !== undefined && before !== synthId) synthAudio.setLive(before, { bend: 0, wheel: 0, pressure: 0 });
      liveLanesRef.current.set(source.name, synthId);
      synthAudio.setLive(synthId, live);
    };
    if (message.type === 'pitchBend') { gesture({ bend: message.value }); return; }
    if (message.type === 'pressure') { gesture({ pressure: message.value }); return; }
    if (message.type === 'controlChange') {
      // A knob on the controller. While a parameter is waiting to be learned, the first knob turned
      // is tied to it; otherwise a knob that is tied moves its parameter.
      const waiting = midiLearnRef.current;
      if (waiting) {
        setMidiTies(current => { const next = withTie(current, { channel: message.channel, controller: message.controller, target: waiting }); storeMidiTies(next); return next; });
        setMidiLearn(null);
        return;
      }
      const tie = tieFor(midiTiesRef.current, message.channel, message.controller);
      if (tie) applyParamTargetRef.current(tie.target, message.value / 127);
      else if (message.controller === 1) gesture({ wheel: message.value / 127 });
      // The sustain pedal, on whatever lane each kept note was played into.
      else if (message.controller === SUSTAIN_PEDAL && (place !== 'default' || part !== null)) sustainRef.current.pedal(source.id, pedalDown(message.value)).forEach(letGo);
      return;
    }
    // While a drum is waiting to be learned, the first note played is its pad's from then on.
    const waitingPad = midiPadLearnRef.current;
    if (waitingPad) {
      const next = withPad(midiPadsRef.current, waitingPad, message.note);
      midiPadsRef.current = next;
      midiPadLearnRef.current = null;
      storePads(next);
      setMidiPads(next);
      setMidiPadLearn(null);
      return;
    }
    // A pad is a note on the drums' channel, or any note from a device sent to the drums: it plays
    // its drum, and while recording it is written on the step being played. A note that is no drum
    // here does nothing.
    if (place === 'drums' || part === 'drums') {
      const instrument = drumForNote(message.note, midiPadsRef.current);
      const drums = drumStateRef.current;
      if (!instrument || !drums[instrument]) return;
      const velocity = Math.max(0.05, message.velocity / 127);
      played({ kind: 'hit', drum: instrument, velocity }, drums[instrument].settings);
      if (drumHeard(drums, instrument, kitMixRef.current)) void drumAudio.playDrumHit(instrument, drums[instrument].settings, velocity);
      const transport = transportRef.current;
      if (midiModeRef.current === 'record' && transport?.running && playhead.get('drums') >= 0 && !localService.lockedBy(DRUMS_PART)) {
        // On the step the player is hearing, as a recorded note is: the scheduler is ahead of that.
        const context = engine.getContext();
        const { step } = recordPosition({
          heardTicks: transport.ticksAt(context.currentTime - (context.outputLatency || 0)), scheduledTicks: transport.scheduledTicks,
          playheadStep: playhead.get('drums'), ticksPerStep: 2, steps: drums[instrument].steps.length, strength: 1,
        });
        localService.applyAll([
          { type: 'drum.step', instrument, step, active: true },
          { type: 'drum.stepVelocity', instrument, step, velocity },
        ]);
      }
      return;
    }
    // With the scale lock on a key is moved into the scale here, so playing, recording and the note's
    // release (midiHeldRef keeps this name) all have the note that sounded.
    const noteName = toLock(midiNoteToName(message.note));
    // A device with a lane of its own plays it on every channel; one sent by channel plays the lane
    // its channel's part names. A lane the project does not have plays nothing.
    const synthSnapshot = synthsRef.current;
    const laneId = laneOf();
    const targetSynth = laneId === null ? undefined : synthSnapshot.find(s => s.id === laneId);
    if (!targetSynth) return;
    if (!laneHeard(synthSnapshot, targetSynth.id, kitMixRef.current)) return;

    const velocity = message.velocity / 127;
    const mode = midiModeRef.current;

    if (mode === 'live') {
      if (!targetSynth.synthParams) return;
      // Held under the device's key whether or not it is arpeggiated, so its note-off finds the lane.
      // A key the pedal was keeping lets that note go first, so the same note never sounds twice.
      const heldKey = `${source.id}\n${message.channel}:${message.note}`;
      if (sustainRef.current.struck(source.id, heldKey)) letGo(heldKey);
      midiHeldRef.current.set(heldKey, { synthId: targetSynth.id, note: noteName, device: source.name });
      played({ kind: 'note', lane: targetSynth.id, note: noteName, velocity, on: true });
      if (targetSynth.synthParams.arpeggiator.enabled) {
        liveArpRef.current!.press(targetSynth.id, noteName, velocity, arpLane(targetSynth.id));
      } else {
        void synthAudio.playNote(noteName, targetSynth.synthParams, undefined, velocity, browserMutedRef.current, effectsLoopRef.current, globalTempo, targetSynth.id);
      }
      return;
    }

    const pattern = targetSynth.pattern;
    if (!pattern || pattern.steps.length === 0) return;

    if (mode === 'record') {
      // Written where it was played in the bar, moved to the nearest step by the quantize strength.
      if (targetSynth.isPlaying) recordNote(targetSynth.id, noteName, velocity);
      return;
    }
    // Keys pressed together are a chord: they go on the step the first of them landed on.
    const now = performance.now(), chord = midiChordRef.current;
    const joins = chord !== null && chord.synthId === targetSynth.id && now - chord.at < CHORD_WINDOW_MS;
    const stepIndex = joins ? chord.stepIndex : targetSynth.stepRecordPointer % pattern.steps.length;
    midiChordRef.current = { synthId: targetSynth.id, stepIndex, at: now };
    void upsertStepNote(targetSynth.id, stepIndex, noteName, velocity, joins);
  }, [handleNoteRelease, releaseLiveGestures, upsertStepNote, globalTempo, synthAudio, recordNote, drumAudio]);
  // Someone else in a live session played a note or hit a drum: it is heard here on the same lane,
  // with this browser's own sound, mutes and arpeggiator, and is never recorded or sent on. With
  // snap on and the music playing it starts on the next step here, which hides how long it took to
  // arrive, and its release waits as long, so the note keeps its length. Nothing plays before this
  // page's audio is on.
  const jamHeldRef = useRef(new Map<string, number>());
  useEffect(() => liveJam.connect(played => {
    const context = engine.getContext();
    if (context.state !== 'running') return;
    const transport = transportRef.current;
    let wait = 0;
    if (liveJam.snap() && transport?.running) {
      // A step is two ticks of the transport.
      const ticks = transport.ticksAt(context.currentTime);
      wait = (Math.ceil(ticks / 2) * 2 - ticks) * 60 / Math.max(20, globalTempoRef.current) / 8;
    }
    if (played.kind === 'hit') {
      const drums = drumStateRef.current, track = drums[played.drum];
      if (!track || !drumHeard(drums, played.drum, kitMixRef.current)) return;
      void drumAudio.playDrumHit(played.drum, track.settings, Math.max(0.05, played.velocity), context.currentTime + wait);
      return;
    }
    const key = `${played.by}:${played.lane}:${played.note}`;
    const lane = synthsRef.current.find(entry => entry.id === played.lane);
    if (!played.on) {
      const held = jamHeldRef.current.get(key);
      if (held === undefined) return;
      jamHeldRef.current.delete(key);
      const release = () => {
        liveArpRef.current!.release(played.lane, played.note);
        synthAudio.stopNote(played.note, lane?.synthParams, played.lane);
      };
      if (held > 0) setTimeout(release, held * 1000); else release();
      return;
    }
    if (!lane?.synthParams || !laneHeard(synthsRef.current, lane.id, kitMixRef.current)) return;
    jamHeldRef.current.set(key, wait);
    if (lane.synthParams.arpeggiator.enabled) {
      const press = () => liveArpRef.current!.press(lane.id, played.note, played.velocity, arpLane(lane.id));
      if (wait > 0) setTimeout(press, wait * 1000); else press();
    } else {
      void synthAudio.playNote(played.note, lane.synthParams, undefined, played.velocity, browserMutedRef.current, effectsLoopRef.current, globalTempoRef.current, lane.id, wait > 0 ? context.currentTime + wait : undefined);
    }
  }), [synthAudio, drumAudio]);
  return { recordedStep, endRecordedHolds, handleNotePlay, handleNoteRelease, computerKeyNotes, handleMidiDestinationChange, handleMidiMessage };
}
