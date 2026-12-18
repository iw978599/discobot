# Automation for the rest of the project

Asked for by the owner on 2026-12-17 ("automation for the rest of the project", roadmap plan
item 28). A synth lane's parameters and sends (`docs/agents/editing.md`) and each drum's settings
(`docs/DRUM_AUTOMATION_PLAN.md`) already have a value per step. This plan is the rest, in the order
it is built. How far it has got is at the end.

## What is left, and in what order

1. **Effects automation** (this plan's stage 1): the shared effects' levels, per step of a scene.
2. **Ramps between steps**: a step's value glides to the next step's instead of being held, chosen
   per automated parameter, for lanes, drums and effects. Wanted for a hardware knob's recorded
   sweep, which is otherwise a staircase.
3. **Automation in MIDI files**: a lane's automated parameters written as controller messages on the
   lane's channel (the same numbers MIDI Learn would tie them to where there is a common one).
4. **Knobs on screen following the automation** while the song plays.
5. **Tempo changes inside a scene** and **automation laid along the song** rather than inside a
   scene's pattern: each is large and changes how a song is edited. Asked about before being built.

## Stage 1: effects automation

### Decisions (the coordinator's; the owner may change them)

- **What can be automated** (`FX_AUTOMATABLE`, each its knob's range): the delay's mix and
  feedback, the reverb's mix, the phaser's mix, the chorus's mix, the drive's tone, the master EQ's
  low, mid and high, the synth and drum returns, and aux A's and aux B's levels. Each is an
  `AudioParam` live, so a step's value is a glide, not a rebuild. Not automated: the delay's time
  (a moving delay time pitches the repeats), the reverb's decay and kind and the drive's amount and
  kind (each rebuilds a node), on/off switches, rates and syncs.
- **Where it is kept**: on the scene, `scene.fxAutomation` (an `Automation`: for each automated key,
  a value per sixteenth of the scene, `sceneBars × barSteps(signature)`, or null), as the scene's
  signature and tempo are, read from the open scene's slot in `scenes` (the live lanes and drums
  cannot carry it). Absent means none and is never stored; `restoreContent` takes the key away as it
  does the others, so an older project loads, hashes and syncs as before. Sanitized like a drum's
  (`sanitizeFxAutomation`: known keys only, clamped to the knob's range, exactly as long as the
  scene's steps). Read the `add-project-field` skill first.
- **Edited** through one typed operation, `scene.fxAutomation` (`{ key, steps, values }`, a value
  for each step named, null takes one off), undone and shared, its live-session key the scene's
  (`scenes/<scene>/fxAutomation/<key>`). A drawn line is one undo run (`localService.undoAs`). Any
  edit that changes a scene's length or signature resizes it (`resizeEachBar`, `resizeBars`, as the
  drums' automation does); copying a scene copies it.
- **Plays the same live and in export.** Live, the scheduler hands each sixteenth's values (the
  step's value, or the project's own setting where the step has none) to the engine at that step's
  audio-clock time, through one new `AudioEngine` method that glides each parameter on both effect
  buses with `glide` (never `setTargetAtTime` directly: see `docs/agents/effects-and-mix.md`). Stop
  puts the project's settings back. In song mode it is the playing scene's. An export builds a
  timeline for each automated parameter bar by bar (`sceneAsBars` slices it) and schedules it on
  the export graph the way `sendTimeline` does a lane's sends. A project with no effects automation
  renders bit for bit as before: hold a test to it.
- **The effect settings themselves never change** while automation plays, as for lanes and drums.
- **Editing in the effects unit**: an Automation row in the effects unit, a choice of parameter and
  a row of values for the open scene's bar on show (with the drum grid's bar choice), drawn like the
  drums' `DrumAutomationRow`. Auto records an effects knob turned while the song plays, as it does a
  lane's and a drum's.
- **Undo, saving, live sessions** come from the store as for every edit.

### Tests

- `storeEdits.test.ts` and `storeOps.test.ts`: the operation, what it answers, emits and saves.
- A unit test of the step values and the timeline (live and export agree, as `automation.test.ts`
  holds for lanes).
- A unit test that an export of a project without effects automation is unchanged.
- A browser spec: draw a value, play, read the engine's parameter (wrap `AudioContext` as
  `audio-load.spec.ts` does), and undo.

## Stage 6: automation laid along the song

Automation that belongs to the song rather than to a scene's pattern: a line through points, drawn on the song's Timeline, for
one lane parameter or one shared-effects knob. Built after tempo changes inside a scene (stage 5, on another branch).

### Decisions (the coordinator's; the owner may change them)

- **Stored** as `songAutomation` on the project, beside `audioTracks`: `Array<{ id, target, points: Array<{ tick, value }> }>`
  (`services/songAutomation.ts`). Absent means none and is never stored; `restoreContent` takes the key away as it does
  `audioTracks`, so an older project loads, hashes and syncs as before (no `SCHEMA` bump: nothing in a lane's or the effects'
  defaults changed). At most 8 envelopes, one to a target. A `target` is `lane:<laneId>:<key>` (a key in `AUTOMATABLE`, on a lane
  that exists) or `fx:<key>` (a key in `FX_AUTOMATABLE`). Points are whole song ticks (32nd notes from the song's first beat,
  as audio clips are placed), in order, one to a tick, at most 256, each value held to the parameter's range (rounded where it is
  whole). A lane taken away takes its envelopes with it (`synth.remove`).
- **A value at a tick** (`songAutomationAt`): a straight line between points, the first point's value before the first and the
  last's after the last. An envelope with no points says nothing.
- **Edited** by three typed operations, all undone and shared (live-session key `'songAutomation'`): `songAutomation.add`
  (`{ id, target }`, the id made by the caller; refuses a malformed or taken id, a target that cannot be automated or is already
  there, a ninth), `songAutomation.patch` (`{ id, points?, target? }`) and `songAutomation.remove`. A drag is one edit, made
  when it is let go; a run of keyboard moves of one envelope is one undo step (`localService.undoAs('song-automation:<id>')`).
- **Precedence**: in Song play mode only, an envelope replaces that parameter's scene automation and the lane's or effect's own
  setting for the whole song. In Scene mode, and in a scene, loop or stems export, envelopes are ignored. The project's settings
  never change.
- **Read once a sixteenth**: a tick is held to the sixteenth it is in (`sixteenthOf`), whatever the lane's step size, so live
  playback and export read the same values. The live scheduler (`useStudioTransport`, song mode) hands a lane's envelope values to
  `stepVoiceParams` and `stepSends` as the `held` values (the way a knob being recorded plays) and the effects' to
  `AudioEngine.automateEffects` at each sixteenth, which glides them; a lane with no envelope is sent exactly what it was. A Song
  WAV hands `renderSynthBars`, `sendTimeline` and `fxTimeline` the same values (`songLaneOf`, `songFxOf`), so the sweep that was
  heard is the one rendered. A Song MIDI writes a lane's envelope as controller messages (`AUTOMATION_CC`) at each sixteenth where
  the controller's value changes, and leaves the scenes' automation of that parameter out; a parameter with no controller is
  not written. The shared song page plays them too.
- **Editing**: under the audio tracks on the Timeline, an Add Automation menu (a lane's parameters, then the effects' knobs,
  each target once) and a row for each envelope as wide as the song (`EnvelopeRow`): click the row to add a point (snapped to a
  sixteenth, two ticks, the value from the height), drag a point to move it, double-click it or press Delete to take it out; with
  the keyboard Left and Right move it a sixteenth and Up and Down change its value by a fiftieth of the range. A point is a focusable
  button named like "Synth 2 Cutoff point at bar 3, 1.2k".

### Tests

`songAutomation.test.ts` (the checks, the value at a tick, what is stored and carried, undo, live and export agreeing for a lane, its
sends and the effects, a project without envelopes rendering as before, the Song MIDI), the cases in `storeEdits.test.ts` and
`storeOps.test.ts`, and `song-automation.spec.ts` (written and parsed, left to GitHub's checks).

### How far it has got

- 2026-12-17: stage 6 built. Not verified by ear, and not run in a browser on this machine. Not done: a lane's knob on screen does
  not follow an envelope while the song plays (stage 4 follows the pattern's automation only), the desk layout's Song view has no
  envelope rows, and an envelope's line is straight in value (a cutoff does not glide by ratio between points).

## Not verified by these stages

Sound is not verified by tests: say "not verified by ear".

## How far it has got

- 2026-12-17: the plan written. Stage 1 built: `scene.fxAutomation` and its operation, `services/fxAutomation.ts`, `AudioEngine.automateEffects`, the
  export timeline in `connectEffects`, `FxAutomationRow` under the effects unit with the drum grid's bar choice, and Auto (`FX_PASS_KEY`). Unit
  tests: `fxAutomation.test.ts` (checks, resizing, live and export agree, a project without any exports as before, the live engine) and the cases
  in `storeEdits.test.ts` and `storeOps.test.ts`; `fx-automation.spec.ts` is written and parsed, and left to the checks on GitHub. Not verified by
  ear, and not run in a browser on this machine. Choices beyond the plan: the operation names no scene (it is the open scene's, like
  `scene.signature`); a scene's list is fitted to its bars at `commitScene` (it goes round again when the scene grows, as a drum's does);
  an effect that is switched off stays off whatever a step says; an aux bus automated up from nothing is built in an export.
- WebAssembly for the synth was tried first, the same day, and not taken: an AssemblyScript build
  of the voice's hot path was at best 1.04 times as fast as the JavaScript (the maths functions
  `tanh`, `tan` and `2 ** x` are about two thirds of a voice's time, and are no faster there). Fast
  approximations of those functions would roughly halve a voice's cost in JavaScript; they change
  the sound by a very little, so they are the owner's ear decision.

## Stage 2: ramps between steps

### Decisions (the coordinator's, and the choices made in building it)

- **Chosen per automated parameter**, by a Ramp switch (`Toggle`) beside the row's Auto, Erase and Clear, named
  "Synth 1 Cutoff automation ramp", "Snare Tune automation ramp", "Delay mix automation ramp". Off is the default and is
  stored as nothing. Auto recording is unchanged and does not switch it on.
- **Stored** as a list of keys beside the automation it belongs to, absent when empty (`services/automationRamps.ts`):
  `pattern.automationRamps` and `scene.laneAutomationRamps` (by lane id), a drum's `stepAutomationRamps` (on the track and
  in each scene's `drums[row]`) and `scene.fxAutomationRamps`. The list says which parameters, not where, so it does not
  change when steps are resized, copied or cut into bars, and it is not tidied against the automation: a switch on a
  parameter that has no values yet stays on. Only keys that can be automated are kept.
- **Edited** by `pattern.write` for a lane (a lane's whole pattern is already one operation), and by two new operations,
  `drum.automationRamp` and `scene.fxAutomationRamp`, each `{ key, on }`, undone and shared.
- **What a ramp does.** A step with a value glides linearly to the next step in the same bar that has one, over the time
  between them; the steps between hold no value of their own and are part of the glide. With no later value in the bar the
  step's value is held for its step, and steps before a bar's first value or after its last play the sound's own, so an
  older project and a parameter with a ramp but no later value sound as they did. A glide does not cross a bar line:
  an export works a bar at a time (`sceneAsBars`), and live and export must send the same points. (Wanted for a hardware
  knob's recorded sweep, which Auto fills with a value on every step, so only the last step of a bar is a step.)
- **Playback**, live and in export from the same functions: a lane's voice parameters and sends are read at
  `RAMP_POINTS` (8) points to a step (`stepVoiceParams`/`stepSends` take a `RampAt`), the first being the step's start,
  and the other seven are sent timed through the `synthAudio.automate` that already carries the step's start, so
  `SynthCore` has no new DSP; the sends and the effects glide to each point (`glide`, keeping the `NEAR_SILENT` rule). A
  drum hit takes the glide's value at its own time (`hitSettings` with the hit's offset in the step). A whole-number
  parameter is rounded. The MIDI export reads no ramps (stage 3 is MIDI automation).

### Tests

`automationRamps.test.ts` (the arithmetic, the lists, export against the scheduler's sequence point by point, a project
without ramps rendering bit for bit as before, the drums, the effects timeline, what is stored and carried), the cases in
`storeEdits.test.ts` and `storeOps.test.ts`, and `automation-ramps.spec.ts` (written and parsed, left to GitHub's checks).

### How far it has got

- 2026-12-17: stage 2 built. Not verified by ear, and not run in a browser on this machine.

## Stage 3: automation in MIDI files

A lane's automated parameters are written to Scene MIDI and Song MIDI as Control Change messages on the lane's channel, at each
step's tick and, for a ramped parameter, at the glide's eight points to a step (`services/automationMidi.ts`). The controller
numbers are `AUTOMATION_CC`, listed in `docs/agents/midi-and-recording.md`. A value is 0 to 127 across the parameter's range as a
knob travels. Not written: effects and drum automation, macros. MIDI import is unchanged (it reads no controllers). Tests:
`automationMidi.test.ts` parses the file for the messages' ticks and values and holds a project without automation to its old bytes.

### How far it has got

- 2026-12-17: stage 3 built. Choices beyond the plan: a step with no value writes nothing (the file does not carry "the sound's
  own" setting, which the exporter does not know); a repeated value is not written again; swing does not move a controller message.
  Not verified in a DAW, and not verified by ear.

## Stage 4: knobs on screen follow the automation

While a lane plays, each of its automated knobs shows the value its step plays (pointer, figure, `aria-valuenow`), and its own
setting again at Stop or on a step with no value. Derived from the playhead and the automation through a `useSyncExternalStore`
only an automated knob subscribes to (`services/automationView.ts`, `hooks/useAutomatedValue.ts`), so nothing is set from the
scheduler and no other unit renders; the step is shown when it is heard. Lanes only: the effects' and drums' knobs do not follow
yet. A ramped parameter shows its value at the step's start (one change a step, not a smooth sweep). Details in
`docs/agents/interface.md`.

### How far it has got

- 2026-12-17: stage 4 built; `automationView.test.ts`, and `automation-knobs.spec.ts` written and parsed, left to GitHub's checks. Not
  run in a browser on this machine. Stage 5 (tempo changes inside a scene, and automation laid along the song) is to be asked about
  before it is built.

## Stage 5: tempo inside a scene

Asked for by the owner on 2026-12-17 ("build both"). Decisions (the coordinator's; the owner may change them):

- **One end tempo per scene**, not a tempo per step: `scene.tempoTo` (20 to 400, to a tenth, like `scene.tempo`; absent keeps one
  tempo, never stored). The scene starts at its own tempo, or the project's, and reaches `tempoTo` on its last sixteenth, in even steps
  of one a sixteenth. Faster is an accelerando, slower a ritardando; a longer one is two scenes in a row, the second starting where the
  first ends. Edited with the To field beside the scene's Tempo in the song unit, through the operation `scene.tempoTo` (undone, shared).
- **Live and export agree tick for tick**: both ask `services/tempoRamp.ts`. Live, the transport already asks the tempo of every tick
  (`tempoAt`); an export lays a moving bar's ticks out one by one (`BarTime.ticks`) and places everything with `timeInBar`.
- **Still at the project's tempo**, as for a scene's own tempo: swing, the arpeggiator, synced LFOs and effects.
- Scenes without `tempoTo` play and export exactly as before.

### How far it has got

- 2026-12-17: built: `scene.tempoTo` and its operation, `services/tempoRamp.ts`, the transport, the song's length and timeline, WAV
  (`BarTime.ticks`, `timeInBar`) and MIDI (a tempo event each sixteenth the whole-number tempo changes), and the To field. Unit tests in
  `sceneTempo.test.ts` (the steps, live and export agreeing tick for tick, the song's length and its inverse, MIDI) and the store's
  tables; a case in `scene-tempo.spec.ts`, left to the checks on GitHub. Not verified by ear.
