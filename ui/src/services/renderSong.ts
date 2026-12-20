import type { ProjectState } from './localService';
import { applySceneMutes, songBars } from './songPlayback';
import { renderArrangementWav } from './wavExport';
import { loadCymbals, loadLaneSamples, loadSoundSamples } from './builtInWaves';
import { heardDrums } from './kitMix';
import { soundIn } from './sceneSounds';

// A published or shared song, read from its file, rendered to a WAV by this browser. Used by the
// song's own page and by the play buttons on a person's page, so a song sounds the same from either.
export async function renderProjectWav(project: ProjectState) {
  return renderArrangementWav({
    tempo: project.tempo, drumState: heardDrums(project.drumState, project.drumKitMix), drumKitId: project.selectedDrumKitId,
    drumMasterVolume: project.drumMasterVolume, drumSwing: project.drumSwing, drumSwingGrid: project.drumSwingGrid, drumFx: project.drumFx, effectsLoop: project.effectsLoop,
    // Each lane's shared sound; a scene with one of its own brings it in its bars.
    synths: project.synths.map(synth => ({ id: synth.synthId, pattern: synth.pattern, synthParams: soundIn(null, synth.synthId, synth), muted: false, solo: false, swing: synth.swing })),
    bars: applySceneMutes(songBars(project.song, project.scenes), project.synths.map(synth => ({ id: synth.synthId, muted: synth.muted, solo: synth.solo })), project.drumKitMix),
    // The song's envelopes, as in a Song WAV.
    ...(project.songAutomation ? { songAutomation: project.songAutomation } : {}),
    // The app's own waves come with it, so a lane that plays one sounds here as it did when shared.
    drumCymbals: await loadCymbals(project.selectedDrumKitId),
    synthSamples: await loadLaneSamples(project.synths.map(synth => ({ id: synth.synthId, synthParams: soundIn(null, synth.synthId, synth) }))),
    soundSamples: await loadSoundSamples(project.synths.flatMap(synth => project.scenes.flatMap(scene => (scene.sounds?.[synth.synthId] ? [scene.sounds[synth.synthId].synthParams] : [])))),
  });
}
