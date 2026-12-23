# Names and licences

Part of `AGENTS.md`, moved here to keep that file small. Read it before naming anything the app shows, or adding a
dependency, a font, a sound or someone else's code. The owner set these on 2026-12-23, before selling the app in the
Google Play and Apple stores.

- Nothing the app shows names another maker, its products or its trademarks: synth models, kits, presets, effect
  presets, recordings, Help and the songs' hints are named for how they sound ("Fat Mono", "Deep / Analog", "Worn
  tape", "Concert Grand Piano"). Ids keep the old names (`juno-106`, `tr-808`, `steinway-piano`), so saved projects
  open unchanged; a stored name that changed is translated where it is shown (`RENAMED_PRESETS` in `lanes.ts`). Code
  comments, tests and docs may still say what a model was modelled on. A new preset on a model takes the model's shown
  name or a word for its sound, never the model id's. `ui/test/shownNames.test.ts` holds every shown list to this: add
  a new list of shown names there. Naming another program's file format to import it ("a Vital preset") is fine.
- A licence must allow the app to be sold in both stores. Fine: MIT, BSD, ISC, Apache 2.0, zlib, the SIL Open Font
  License for fonts, CC0 for sounds. GPL and LGPL are fine on Google Play but clash with Apple's App Store terms. Two are
  in already: eSpeak NG (GPL-3.0, the Vocoder's voice) and LAME through lamejs (LGPL-3.0, MP3s). An iPhone build must
  leave them out or replace them (the system's own speech and AAC encoder). Add no other GPL or LGPL code, and nothing
  whose licence forbids selling or asks for a share, without the owner's say-so.
- Credit everything bundled in Help's Credits (`help-credits` in `manual.ts`), and record a bundled sound in
  `docs/BUNDLED_AUDIO.md` as before.
- The app's own code is the owner's, under GPL-3.0, so the owner can ship a store build under other terms. Keep it so:
  take no outside contribution without the owner agreeing to how it is licensed.
