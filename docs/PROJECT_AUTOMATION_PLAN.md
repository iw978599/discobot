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
