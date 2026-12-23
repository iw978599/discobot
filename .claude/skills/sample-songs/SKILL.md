---
name: sample-songs
description: How to write, change and mix Discobot's sample songs (the songs offered on an empty project) - the data they are written as, the owner's rules for them, and how to measure their levels so they do not clip. Use when adding a sample song, changing one, or when the owner reports one sounds wrong.
---

# The sample songs

The songs are data: `SAMPLE_SONGS` in `ui/src/services/sampleSongs.ts` (most in a file of their
own under `ui/src/services/songs/`, with shared helpers in `helpers.ts`), each a
`SampleSong` (types in `ui/src/services/sampleSong.ts`). `buildSampleSong` turns
one into a project file from the open project's file, and the app opens it as a
new project. The strip on an empty project lists them all (`StarterUnit.tsx`).

## Writing one

- **Lanes** (up to five): a built-in preset's id, a `name` (every lane has one),
  and an optional `sound` laid over the preset (inserts, sends, arpeggiator,
  duck, `glide` and `vibrato` from the helpers, a `layer`, `unison`, `modMatrix`). `octaveShift` and `swing` as wanted.
- **Scenes**: `signature` (absent is 4/4), `bars` (1, 2, 4 or 8), `tempo` (the scene's
  own; absent is the song's), `laneBars` (a lane shorter than the scene, which loops; its
  notes and automation are that long), `mutes` (`{ lanes, drums }` muted in the scene with
  their notes kept; every scene stores its mutes, all off unless listed), notes per lane
  as a list of bars of `Placed` (`[step, notes, length, velocity, extra]`, steps
  counted in sixteenths within the bar: 16 in 4/4, 12 in 3/4 and 6/8, 20 in 5/4,
  14 in 7/8, 24 in 12/8), `drums` as a list of bars of `Hits`, and `automation`
  per lane (a value or null for every step of the lane: use `ramp` and `held`). A hit in
  `Hits` may be `[step, velocity, repeats, chance]`. `drumAutomation` moves a drum's settings
  (`volume`, `tone`, `extra`, `tune`, `pan`, `delaySend`, `reverbSend`) through the scene, by drum and
  then setting: a value or null for every step of the drum grid (bars times the bar's sixteenths), with
  `ramp`, `held`, `segment` (from a step on), `perStep` and `tail` (a send low except on a phrase's
  last hit). A value replaces the drum's own setting for a hit on that step, so write absolute values
  (a send's default is 1). On the Recorded kit automate volume, pan and sends: a recording may not answer tone
  or the second knob. `sampleSong.test.ts` fails if the store would repair it.
- **The newer features** (2026-12-18): `loops` (a lane starting again after so many steps, a
  12-step loop over bars of 16), `shares` (a lane's part shared between scenes: written in the first
  scene that names it, taken whole by every later one, so leave the lane's notes out there), `ramps`
  and `drumRamps` (automated parameters that glide between steps), `fx` and `fxRamps` (the shared
  effects' automation, a value or null for every sixteenth of the scene, keys from `FX_PARAMS`). On the
  song: `rows` (drum rows added after the eight, `extra1` to `extra8`, each with a `percType` or
  `cymbalType`; hit them in `Hits` by that id) and `envelopes` (automation along the song, Song mode
  only: `lane:<n>:<key>` or `fx:<key>`, through points `[entry, bar, value]` placed by the order's
  entries; a lane's level is scaled by `level` as automation is).
- **A scene's own instrument** (`sounds`, by lane): a built-in preset and a `sound` laid over it,
  for a lane that plays another instrument in that scene (`docs/SCENE_SOUNDS_PLAN.md`). It keeps
  the lane's `pan`, `fxSends` and `duck` from the song's lane and takes the preset's own level:
  give it a `gain` when the song raised the lane's (the measuring script shows it). An arpeggiator,
  a glide or a vibrato is part of the sound, so a lane that has one names it again.
- **Guests** (`guests` on the song, `guests` on a scene): only instruments in `FEATURED_GUESTS`,
  under fixed ids shaped like a guest's. A scene gives each its `volume` and its settings
  (`state`), written in that guest's own shape, read from its page's source (Choir takes any of
  its controls by id; Logic Rhythm takes its whole rack). A scene that does not name a guest mutes
  it. A guest's tempo is the song's, and it counts quarter-note beats, so one that keeps its own
  bar (Logic Rhythm) suits 4/4 only. Guests are not measured, and are loaded only once the
  listener allows the site. A guest may take one of Discobot's voices through its own settings
  (Axis Stack's `source: { mode: 'discobot', id: 'drums' }` in Glass Arithmetic, `songs/axisStack.ts`): then the voice leaves
  Discobot's mix and returns through the guest, so name the guest in every scene that has that voice
  playing (a scene that does not is muted, and the voice goes silent), and keep its `volume` so the
  voice is as loud as it was. A guest's gesture loop in beats is timed by the host's beat count, which
  runs on through every scene, so write it a bar or two long (or short of a beat) to land on the bar
  wherever the scene starts. Discobot Rack (Copper Meridian, `songs/discobotRack.ts`) plays a lane's notes: its
  patch holds a `discobot-lane` module for the lane, the lane's own preset is heard only where the guest is not
  allowed, and a lane gives it one note at a time. Keep the same module ids in every scene, or it starts afresh.
  Axis Stack's Grit drive (up its pad) is far steeper than it looks: 0.02 lifts quiet sound five times, 0.3 about
  fifty, and the drums came back 15 dB louder in The Sky Opens. Keep it at 0, or work out the loudness from its
  page's formulas (`driveCurve`, the `crush` worklet) and set the scene's `volume` to match.
  A guest named in a scene as `muted: true` is silent there and given its settings all the same: The Sky Opens has
  Axis Stack let go of the drums that way, and takes and gives them back in scenes without drums.
  The rack can be measured, unlike the others: its engine (`RackEngine` in its repository) runs in Node, and its
  `readPatch` shows whether it takes the patch as written. It changes a note above two octaves from C4 to a C.
- **Song**: `order`, scenes with repeats; `kit`, `drums` (per-drum settings such
  as `percType`, `cymbalType` or a drum's own `reverbSend`/`delaySend`, where 1 is the
  default and is not stored), `drumSends`, `effects` laid over the defaults.
- Notes are sharps (`'C#4'`, never `'Db4'`). An aux bus's `sync` takes only
  `RATE_SYNCS`; the shared delay's takes `DELAY_SYNCS`.

## The owner's rules

- **No lane says "Generic"** (2026-10-20): every lane is a synth model's preset,
  or a preset on the plain engine (a recorded instrument), which a lane calls by
  the preset's name.
- **Every lane is named.**
- **No maker's name** (2026-12-23): a song's name, hint and lane names say how a sound is, never the instrument or maker it follows ("a clav", "a string machine", not a brand). `shownNames.test.ts` checks it; `docs/agents/names-and-licences.md` has the rule.
- **Show the app off**: the songs should use the newer features (time
  signatures, strum, swing, the arpeggiator, inserts, aux buses, automation,
  effect clones, percussion, recorded instruments, five lanes).
- **Every song plays all five lanes and lasts at least two minutes**
  (2026-10-26). `sampleSong.test.ts` checks both.
- **No two songs in one key** (2026-12-21: the owner heard them as much the same). `sampleSong.test.ts`
  holds a table of keys. `inKey` in `helpers.ts` moves a finished song, unless a guest of its plays notes.
- **No one else's tune.** A song "after" someone borrows a style or a way of
  building, never a melody: anything bundled must be ours to redistribute.
- They are written by reasoning and have not been heard: say "not verified by
  ear", and change them when the owner says how they sound.

## Mixing: do not skip this

The owner heard clipping in a song whose loudest section summed to full scale
before any effect. Every part was fine alone; together they were not.

1. Run `node --import tsx scripts/measure-songs.mts` (or with a song's id). It
   renders each section's dry mix (lanes and drums, by the exporter's own
   functions, at the scene's own tempo) and prints its peak, and each part's.
   It plays lanes muted in a scene as well, so a break measures louder than it is.
2. Each song's **loudest section should peak near 0.5**, which leaves room for
   the reverb, echoes and drive on top. Set the song's `level` (scales every
   lane's level and every automated level, so swells keep their shape) and
   `drumVolume`; change single lanes' `gain` only to balance parts. A `gain` in a
   lane's `sound` replaces the preset's own, it does not multiply it: look the
   preset's up before raising one.
3. Measure again after any change to a song's notes, sounds or levels.

## Tests

`ui/test/sampleSong.test.ts` opens every song through the store and fails if
anything had to be repaired, if a lane has no name or would say Generic, or if
a scene's length, notes or automation are wrong. The first song is tested in
detail. `ui/test/browser/starting-points.spec.ts` lists the songs by name in
order: change it with the list.
