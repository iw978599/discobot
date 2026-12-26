// The drums and the shared effects: the kit, steps, settings, mutes and sends, Reset, and the
// starting points offered on an empty project (beats and sample songs). Split out of useStudio.tsx.
import { drumsMuted } from '../services/unitActivity';
import { useCallback, useEffect } from 'react';
import { DrumState, DrumRow, DrumSettings, DrumKitId, EffectsLoopState, ExtraDrum, FxSendLevels } from '../types';
import { EXTRA_DRUMS } from '@discobot/engine';
import { localService } from '../services/localService';
import { DRUMS_PART, lanePart } from '../services/lockedParts';
import { createBuiltInPresets } from '../services/builtInPresets';
import { STARTERS, projectIsEmpty, starterDrums, starterPattern } from '../services/starters';
import { buildSampleSong } from '../services/sampleSong';
import { SAMPLE_SONGS } from '../services/sampleSongs';
import { sentAutomation, stepsThrough } from '../services/automation';
import { drumPassKey, splitDrumAutomated } from '../services/drumAutomation';
import { FX_PASS_KEY, splitFxAutomated } from '../services/fxAutomation';
import { barSteps } from '../services/patternLength';
import { playhead } from '../services/playhead';
import { normalizeDrumFx, normalizeEffectsLoop } from './studioState';
import type { StudioCore } from './useStudioCore';
import type { SwingTemplate } from '../services/grooves';

// What this part of the studio uses from the rest of it.
export interface StudioDrumsNeeds {
  handleImportProject: (data: unknown) => Promise<boolean>;
}

export function useStudioDrums(core: StudioCore, needs: StudioDrumsNeeds) {
  const { kitMixRef, engine, sceneLengthRef, synthsRef, drumStateRef, signatureOfRef, currentSceneIdRef, setStorageError, setPlayMode, setShowStarters, projectOpens, scenesRef, drumFxRef, effectsLoopRef, autoRecordingRef, autoPassRef, transportRef, endDrumPassesRef } = core;
  const { handleImportProject } = needs;
  // The kit and the drums are applied by the drumKitChanged event. The answer is handed back
  // for the caller to audition: its own copy of the drums is from before the change.
  const handleDrumKitChange = useCallback(async (kitId: DrumKitId, applyDefaults: boolean): Promise<DrumState | undefined> => {
    const result = localService.setDrumKit(kitId, applyDefaults);
    return result.ok ? result.value.drumState : undefined;
  }, []);
  const handleDrumStepToggle = useCallback((instrument: DrumRow, step: number, active: boolean) => {
    localService.setDrumStep(instrument, step, active);
  }, []);
  const handleDrumStepVelocity = useCallback((instrument: DrumRow, step: number, velocity: number) => {
    localService.setDrumStepVelocity(instrument, step, velocity);
  }, []);
  const handleDrumStepDetail = useCallback((instrument: DrumRow, step: number, detail: { probability?: number; ratchet?: number }) => {
    localService.setDrumStepDetail(instrument, step, detail);
  }, []);
  // One setting of a drum written into a pass of Auto recording at `step`: the steps passed since it was
  // last written take the value its knob was left at, and `step` takes `value`.
  const writeDrumPass = (instrument: DrumRow, step: number, moved: Record<string, number>) => {
    const track = drumStateRef.current[instrument], pass = autoPassRef.current.get(drumPassKey(instrument));
    if (!track || !pass) return;
    const length = track.steps.length, now = transportRef.current?.scheduledTicks ?? 0;
    for (const [key, value] of Object.entries(moved)) {
      const last = pass.step[key], before = pass.held[key];
      const passed = last === undefined ? [] : stepsThrough(last, step, length, now - pass.tick[key] >= length * 2).filter(entry => entry !== step);
      Object.assign(pass, { held: { ...pass.held, [key]: value }, step: { ...pass.step, [key]: step }, tick: { ...pass.tick, [key]: now } });
      localService.setDrumAutomation(instrument, key, [...passed, step], [...passed.map(() => before), value]);
    }
  };
  // One effects knob written into a pass of Auto recording at `step` of the open scene, as a drum's setting is: the steps
  // passed since it was last written take the value the knob was left at, and `step` takes the new one.
  const writeFxPass = (step: number, moved: Record<string, number>) => {
    const pass = autoPassRef.current.get(FX_PASS_KEY), sceneId = currentSceneIdRef.current;
    if (!pass) return;
    const length = Math.max(1, sceneLengthRef.current(sceneId)) * barSteps(signatureOfRef.current(sceneId)), now = transportRef.current?.scheduledTicks ?? 0;
    for (const [key, value] of Object.entries(moved)) {
      const last = pass.step[key], before = pass.held[key];
      const passed = last === undefined ? [] : stepsThrough(last, step, length, now - pass.tick[key] >= length * 2).filter(entry => entry !== step);
      Object.assign(pass, { held: { ...pass.held, [key]: value }, step: { ...pass.step, [key]: step }, tick: { ...pass.tick, [key]: now } });
      localService.setFxAutomation(key, [...passed, step], [...passed.map(() => before), value]);
    }
  };
  // With Auto on and the song playing, the automatable effects knobs a change moves are written into the open scene's
  // automation at the step being heard, and the effects keep the setting they had. What is left of the change is answered,
  // to be made as it always was; null when nothing is left.
  const recordFxAutomation = (next: Partial<EffectsLoopState>): Partial<EffectsLoopState> | null => {
    if (!autoRecordingRef.current || !transportRef.current?.running || playhead.get('fx') < 0) return next;
    const { moved, rest } = splitFxAutomated(next, effectsLoopRef.current);
    if (Object.keys(moved).length === 0) return rest;
    // The pass is one undo step, held open until the passes end.
    if (!autoPassRef.current.has(FX_PASS_KEY)) {
      localService.holdUndo('auto', true);
      autoPassRef.current.set(FX_PASS_KEY, { patternId: 'fx', held: {}, step: {}, tick: {} });
    }
    writeFxPass(playhead.get('fx'), moved);
    // Heard at once, not when the next step begins.
    engine.automateEffects(autoPassRef.current.get(FX_PASS_KEY)!.held, engine.getContext().currentTime);
    return rest;
  };
  // Ends every pass of the drums being recorded; with `write`, each knob turned is first written where it was
  // left, up to the step being heard. The lanes' passes end in the same call (useStudioLanes).
  endDrumPassesRef.current = (write) => {
    const at = playhead.get('drums');
    for (const [key, pass] of autoPassRef.current) {
      if (key === FX_PASS_KEY) { if (write && playhead.get('fx') >= 0) writeFxPass(playhead.get('fx'), pass.held); continue; }
      if (key >= 0 || !write || at < 0) continue;
      const instrument = (Object.keys(drumStateRef.current) as DrumRow[]).find(row => drumPassKey(row) === key);
      if (instrument) writeDrumPass(instrument, at, pass.held);
    }
  };
  // With Auto on and the song playing, the automatable settings a drum's knob moves are written into
  // its automation at the step being heard, and the drum's own setting keeps the value it had. What is
  // left of the change is answered, to be made as it always was; null when nothing is left.
  const recordDrumAutomation = (instrument: DrumRow, settings: Partial<DrumSettings>): Partial<DrumSettings> | null => {
    const track = drumStateRef.current[instrument];
    if (!autoRecordingRef.current || !transportRef.current?.running || !track || playhead.get('drums') < 0) return settings;
    const { moved, rest } = splitDrumAutomated(settings, track.settings);
    if (Object.keys(moved).length === 0) return rest;
    // The pass is one undo step, held open until the passes end.
    if (!autoPassRef.current.has(drumPassKey(instrument))) {
      localService.holdUndo('auto', true);
      autoPassRef.current.set(drumPassKey(instrument), { patternId: 'drums', held: {}, step: {}, tick: {} });
    }
    writeDrumPass(instrument, playhead.get('drums'), moved);
    return rest;
  };
  const handleDrumSettingsChange = useCallback((instrument: DrumRow, settings: Partial<DrumSettings>) => {
    const kept = recordDrumAutomation(instrument, settings);
    if (kept) localService.setDrumSettings(instrument, kept);
  }, []);
  // One setting's automation drawn on some steps of a drum's grid, or rubbed out of them with null.
  // Steps drawn one after another without a pause are one undo step, as a knob's turn is.
  const handleDrumAutomationDraw = useCallback((instrument: DrumRow, key: string, steps: number[], value: number | null) => {
    localService.undoAs(`drum-automation:${instrument}:${key}`);
    localService.setDrumAutomation(instrument, key, steps, steps.map(() => value));
  }, []);
  // Some steps of a drum's automation set to given values at once (the pattern tools move it with the steps).
  const handleDrumAutomationSet = useCallback((instrument: DrumRow, key: string, steps: number[], values: Array<number | null>) => {
    localService.setDrumAutomation(instrument, key, steps, values);
  }, []);
  const handleDrumAutomationClear = useCallback((instrument: DrumRow, key: string) => {
    const track = drumStateRef.current[instrument];
    if (!track?.stepAutomation?.[key]) return;
    localService.setDrumAutomation(instrument, key, track.steps.map((_, step) => step), track.steps.map(() => null));
  }, []);
  const handleDrumAutomationRamp = useCallback((instrument: DrumRow, key: string, on: boolean) => {
    localService.setDrumAutomationRamp(instrument, key, on);
  }, []);
  const handleFxAutomationRamp = useCallback((key: string, on: boolean) => {
    localService.setFxAutomationRamp(key, on);
  }, []);
  const handleDrumMixChange = useCallback((instrument: DrumRow, mix: { muted?: boolean; solo?: boolean }) => {
    localService.setDrumMix(instrument, mix);
  }, []);
  const handleDrumReset = useCallback(() => {
    localService.resetDrums();
    if (kitMixRef.current.muted || kitMixRef.current.solo) localService.setDrumKitMix({ muted: false, solo: false });
  }, []);
  // Fills an empty project with a starting point: its tempo, a bar of drums and a bass line on
  // the first lane. It is one edit, so one undo takes all of it back.
  const handleStarter = useCallback((starterId: string) => {
    const starter = STARTERS.find(entry => entry.id === starterId);
    const synth = synthsRef.current[0];
    if (!starter || !synth?.pattern || localService.refusedByLock([DRUMS_PART, lanePart(synth.id)])) return;
    localService.applyAll([
      { type: 'tempo.set', tempo: starter.tempo },
      { type: 'drum.state', state: starterDrums(starter, drumStateRef.current, signatureOfRef.current(currentSceneIdRef.current)) },
      { type: 'pattern.write', synthId: synth.id, patternId: synth.pattern.id, patch: { steps: starterPattern(starter, synth.pattern, signatureOfRef.current(currentSceneIdRef.current)).steps, automation: sentAutomation(undefined) } },
    ]);
  }, []);
  // One part of the open scene into another scene. It is not an edit to the open scene, so it is not
  // in the undo history; the control that calls this asks first when it would replace something.
  const handleCopyPartToScene = useCallback((toSceneId: string, part: { synthId?: number; drum?: DrumRow }) => {
    const result = localService.copyPartToScene(toSceneId, part);
    if (!result.ok) setStorageError(result.error ?? 'That could not be copied.');
  }, []);
  // The sample song is a project of its own, opened as a file is: nothing here is changed.
  // One of the sample songs, by its id, opened as a new project of its own.
  const handleSampleSong = useCallback(async (id: string) => {
    const song = SAMPLE_SONGS.find(entry => entry.id === id);
    const file = song && buildSampleSong(localService.exportProject(), createBuiltInPresets(), song);
    if (!file) { setStorageError('The sample song could not be made.'); return; }
    if (await handleImportProject(file)) setPlayMode('song');
  }, [handleImportProject]);
  useEffect(() => {
    setShowStarters(projectOpens > 0 && projectIsEmpty(synthsRef.current.map(synth => synth.pattern), drumStateRef.current, scenesRef.current.length));
  }, [projectOpens]);
  const dismissStarters = useCallback(() => setShowStarters(false), []);
  const handleDrumMasterVolumeChange = useCallback((volume: number) => {
    localService.setDrumMasterVolume(volume);
    }, []);
  // A swing template sets the amount and the grid together, as one step of undo.
  const handleSwingTemplate = useCallback((template: SwingTemplate) => {
    localService.setDrumSwing(template.swing, template.grid);
  }, []);
  const handleDrumSwingChange = useCallback((swing: number) => {
    localService.setDrumSwing(swing);
  }, []);
  const handleDrumFxChange = useCallback((next: Partial<{ sends: Partial<FxSendLevels>; returnLevel: number }>) => {
    const previous = drumFxRef.current;
    const updated = normalizeDrumFx({
      sends: { ...previous.sends, ...(next.sends || {}) },
      returnLevel: next.returnLevel ?? previous.returnLevel,
    });
    localService.setDrumFx(updated);
  }, []);
  const handleEffectsLoopChange = useCallback((change: Partial<EffectsLoopState>) => {
    const next = recordFxAutomation(change);
    if (!next) return;
    const previous = effectsLoopRef.current;
    const updated = normalizeEffectsLoop({
      ...previous,
      ...next,
    });
    localService.setEffectsLoop(updated);
  }, []);
  // One effects knob's automation drawn on some steps of the open scene, or rubbed out of them with null. Steps drawn one
  // after another without a pause are one undo step, as a knob's turn is.
  const handleFxAutomationDraw = useCallback((key: string, steps: number[], value: number | null) => {
    localService.undoAs(`fx-automation:${key}`);
    localService.setFxAutomation(key, steps, steps.map(() => value));
  }, []);
  const handleFxAutomationClear = useCallback((key: string) => {
    const length = Math.max(1, sceneLengthRef.current(currentSceneIdRef.current)) * barSteps(signatureOfRef.current(currentSceneIdRef.current));
    localService.setFxAutomation(key, Array.from({ length }, (_, step) => step), Array.from({ length }, () => null));
  }, []);
  // The kit's own mute, which leaves each drum's as it is. Unmuting a kit whose every drum is muted unmutes them all.
  const handleDrumMuteAll = useCallback((muted: boolean) => {
    if (muted || kitMixRef.current.muted) localService.setDrumKitMix({ muted });
    if (muted || !drumsMuted(drumStateRef.current)) return;
    const nextState = Object.fromEntries(
      (Object.keys(drumStateRef.current) as DrumRow[]).map(inst => [
        inst,
        { ...drumStateRef.current[inst], muted },
      ])
    ) as DrumState;
    localService.setDrumState(nextState);
  }, []);
  const handleDrumKitSolo = useCallback((solo: boolean) => { localService.setDrumKitMix({ solo }); }, []);
  // Takes every drum off solo.
  const handleDrumSoloAll = useCallback(() => {
    const nextState = Object.fromEntries(
      (Object.keys(drumStateRef.current) as DrumRow[]).map(inst => [
        inst,
        { ...drumStateRef.current[inst], solo: false },
      ])
    ) as DrumState;
    localService.setDrumState(nextState);
  }, []);
  // A row after the eight drums, the first one free (docs/DRUM_ROWS_PLAN.md): its id, or null when
  // all eight have been added. The id is chosen here, before the operation, as live sessions need.
  const handleAddDrumRow = useCallback((): ExtraDrum | null => {
    const row = EXTRA_DRUMS.find(id => !drumStateRef.current[id]);
    return row && localService.addDrumRow(row).ok ? row : null;
  }, []);
  const handleRemoveDrumRow = useCallback((row: ExtraDrum) => { localService.removeDrumRow(row); }, []);
  return { handleAddDrumRow, handleRemoveDrumRow, handleDrumKitChange, handleDrumStepToggle, handleDrumStepVelocity, handleDrumStepDetail, handleDrumSettingsChange, handleDrumAutomationDraw, handleDrumAutomationSet, handleDrumAutomationClear, handleFxAutomationDraw, handleFxAutomationClear, handleDrumAutomationRamp, handleFxAutomationRamp, handleDrumMixChange, handleDrumReset, handleStarter, handleCopyPartToScene, handleSampleSong, dismissStarters, handleDrumMasterVolumeChange, handleDrumSwingChange, handleSwingTemplate, handleDrumFxChange, handleEffectsLoopChange, handleDrumMuteAll, handleDrumKitSolo, handleDrumSoloAll };
}
