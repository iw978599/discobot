---
name: remix-song
description: Turn a recording (an MP3 or other audio file) into Discobot projects - a faithful regular version and remixes in any style, with the singing kept, tuned, cut up or given to the vocoder. Works out the tempo, key, time signature, structure, chords, notes, drums and lyrics by itself. Use when the owner gives a song to convert, remix, extend or make a 12-inch of.
---

# A recording into Discobot

The owner gives a recording and the versions wanted. **Do not ask for the key, tempo, chords, structure or
words: work them out**, say what you found, and carry on. Ask only when something cannot be had at all (the file).
What they do say about the song beats the analysis every time.

Tools are in `tools/` beside this file. Work in a new folder in the scratchpad (`$W` below), never in the repository.

## Rules

- The recording stays on this computer. Never upload it. Never commit it, its words, its name, or anything
  made from it, and do not add it to the sample songs, unless the owner asks.
- A song may be someone else's. Making the owner a private version is fine; do not publish it or a share link.
- Deliver to the owner's folder in `Downloads` (section 5) under new names. Never overwrite an earlier version: `-v2`, `-v3`.
- You cannot hear. Say so, say what was measured, and name the places most worth listening to (with times).

## 1. Set up (once; reuse an environment that exists)

A Python 3.11 made with `uv` in the scratchpad: `torch` and `torchaudio` 2.6 (the cu124 index), `demucs`, `librosa`,
`basic-pitch` (with `onnxruntime`), `openai-whisper`, `pedalboard`, `soundfile`. All free, about 6 GB with their models.
Run Python with `-I`, and set `TORCH_HOME` to a folder beside `$W` so models are fetched once.

## 2. Analyse

    python -I tools/analyze.py <recording> $W        # about four minutes; each stage is kept, --redo beats,music repeats some

It parts the recording (Demucs), then finds the beats, bars, time signature, swing, key, tuning, a chord for each beat,
sections, the notes of each part, the drums on the grid, and every word with its time. Read `report.md`, **the doubts
first**. `analysis.json` has it all: each section's `chords`, `parts` (notes ready to paste as `[step, note, length,
strength]`), `drums`, `usual` (the hits in most bars), `levels` and `words`.

Settle each doubt from the evidence, not by asking. What went wrong before, and how it was seen:

- **The bar line slipped by a sixteenth or two in the loud parts**, and notes landed at the end of a bar where they
  belonged on the 1. Chords change on the 1; so do most bass notes. If a whole section's bass sits a step or two before
  the bar, move that section's line, not the notes. A chord played just ahead of the bar goes on the 1 in the song.
- **No click**: the tempo drifts and differs between sections. Give each scene its section's `bpm`.
- **The key is a summary.** A song may borrow a chord or lean on another mode in one part, and a voice tuned to the key
  alone is bent a semitone out there. Each section has its own `scale`; check that the untouched voice agrees with it
  wherever the band plays both neighbours, and do not put a line over a chord that has the other one.
- **The tempo changes gear** (a jam at a new speed): `beats` looks for it and says so. If it is missed, chords drift
  across the bars and the bass falls every three steps.
- Sections found a bar early or late, or a pair run together: count in bars from the chord rounds, and name the singing
  by bars (`'@139+8'`) instead of by section.
- A drum pattern that seems to change every bar may be in threes (3+3+3+3+4), or the grid may be out.
- The same section played several times: trust what the repeats agree on, not one pass.
- Notes the splitter smears (a quiet solo, guitar in with piano) are a guess. Tell the owner which.
- Heard words can be nonsense. Read them for sense against the rest and mark the doubtful ones in the lyric sheet.

## 3. The regular version

Start from the draft `tools/regular.ts` makes from the analysis alone (build it as the module, with the work folder after
it). It is steady on purpose: each section plays one pattern (the bass on the rhythm its bars agree on, over the chord
roots; the guitar strumming in the rhythm it was heard to strum; keys holding the chords; the drums' usual bar, a crash
on the section's first beat and a fill into the next), and sections heard alike take the chords their repeats agree on.
**A bar-by-bar copy of every transcribed note was heard as "skittery and weird"**: never go back to that. Copy the draft
beside the analysis and fix what is wrong.

The song as recorded, on Discobot's instruments, with the singing as it was sung and **cleaned, not stretched**:
`python -I tools/polish.py $W` (silence between lines, each held note moved 80% of the way to the section's scale, EQ,
gate, de-esser, compressors and a slow rider) writes `vocal-clean-*.wav`, which `build.mts` carries when it is there. A
module (as below) whose scenes follow the sections, each with its own `tempo`, and whose plan names the section for its
singing: `['v1', 's04']`, or by bars from 0, `['v1', '@7+8']`. `build.mts` cuts that singing where it is quietest near
each bar line and places each piece by where it starts in its own recorded bar, so a band without a click and the
steady scenes stay together and no cut falls in a word (every two bars when a song would pass 128 clips). Keep the
recording's order, lengths and build-ups.

### Mix and master (every version that is to be heard as an MP3)

Build with `STEMS=1` before the command, which also writes each part as `<out>-stem-<part>.wav`, then

    python -I tools/mix.py $W/out                    # out-master.wav, 24-bit, about -14 LUFS, true peak -1 dB

Each part gets EQ and compression for what it is, the melodic ones a shared room and a 2 dB dip under the voice; the
voice gets two doubles from its own take (a few cents and milliseconds apart, panned, louder where it is sung loudest),
a plate and a dotted-eighth echo, and sits 6 dB under the band (`--voice`); the top above 6 kHz is shelved to about -21
dB; the master is glued and limited. It is a mixdown made outside the app: say so beside the MP3s. Guests cannot be
rendered here at all: a version with guests is delivered as its project, to be heard in the app (Record Session
keeps a take of it).

A remix is mastered with `--voice -7 --doubles 0`: its cut-up words are layered already, and the style wants the voice
further in. A version with no singing at all is fine (the dip and the voice's sends are left out). Run at most two
mixes at once: each holds every stem in memory, and four at once ran the machine out.

## 4. A remix

1. **Tempo and feel from the style, chosen near the song**: the singing survives being stretched by about 10%, is
   rough by 25%, and is ruined past that. `vocals.py` allows for half and double time by itself.
2. **Cut the singing**: `python -I tools/vocals.py $W <bpm>` makes `lib-<bpm>.wav/.json`: each line `l01`, `l02`…, and
   any cuts named in `cuts.json` (a word, a phrase). Take stabs from where the band is quiet; in a loud chorus the
   separated voice is smeared.
3. **Write the module** and build it (below). Give the arrangement its own idea of the song: new chords under the same
   tune are welcome if the melody still sits on them.
4. **Then measure** (section 5), fix, and deliver both the project and the preview.

What the owner has said, which holds until they say otherwise:

- Tuning: gentle. A note is moved as a whole, most of the way; the voice's own slides stay. Flattening sounded robotic.
- **No drawn-out, stretched vocal effects.** Cut-up words laid over one another, thrown at the echo, are liked.
- Hats: quiet. Open hats were "almost clipping" at the drums' usual volume while peaking low, since they are nearly all
  treble. Start near `openHH: { volume: 0.16, extra: 0.3, tone: 0.4 }`, `closedHH: { volume: 0.25, tone: 0.45 }`, kick 0.9.
- The voice sits in the mix, not on it, with reverb and echo that can be heard. Use `wetter: { reverb: 3.4, delay: 2 }`.
- **Extended mixes have long stretches (about a minute) with no singing** but stabs and echoes. Begin and end on bare
  drums. Around seven minutes, a real breakdown, then the biggest chorus.
- **Clear the way for a whole line**: no chop, and no chop's echo, in the two bars before it. Chops of the same words
  running up to a line (single words chopped from it, then the line itself) were heard as cutting the line off.
- Cut words must land where the ear puts them. A line's `mark` is where its first word starts, and `beat` puts *that*
  on the beat. A phrase keeps its own rhythm: find which of its words falls on the 1 and place the rest to suit.
- The vocoder suits electronic remixes: a hook, or answers to the singer. It needs low notes in the chord (an octave
  or two under it) for its words to be understood; high chords alone blur them.

### The module

`tools/kit.ts` gives a module the recording's chords and sung lines for any stretch of bars: `const { chords, sung } =
load(W, tempo)`; a scene that carries bars 24 to 31 takes `chords(24, 8)` and `sung(24, 8)`, so the harmony under the
voice is the song's own. `voice`, `root`, `tones`, `play` and `hold` voice the chords.

```ts
import type { Mix } from '<repo>/.claude/skills/remix-song/tools/build.mts';
import { at, bars, louder, ramp } from '<repo>/ui/src/services/songs/helpers.ts';
export default {
  song: { id, name, genre: 'Remix', hint: '', tempo, kit, drumSwing, drumVolume, level, lanes, rows, drums, effects, scenes, order: [] },
  plans: { short: [['in'], ['verse', [['l01', 0], ['l02', 2]]], ['drop', [['hold', 1, 0.6, 3, true]]]], long: [/* … */] },
  voice: { volume: 0.58, sends: { delay: 0.3, reverb: 0.9 } }, wetter: { reverb: 3.4, delay: 2 },
  robots: { drop: { lane: 5, words: 'hook', gain: 0.42 } },
} satisfies Mix;
```

A cut in a plan is `[name, bar, loudness, beat, echo]`: bar and beat from 0; with no beat it falls as sung; `true` puts
it on the echo track. `song` is a `SampleSong`: read the `sample-songs` skill for how one is written, and
`ui/src/services/songs/` for songs. Put a scene with a sound of its own anywhere but first. A robot's words come from
`node tools/speak.cjs ui/public/speech $W hook "the words"`; its lane needs a `sounds` entry in that scene (any preset),
and one note or chord for each word, the words' count a multiple of the notes in the scene.

    cd ui && node --import tsx ../.claude/skills/remix-song/tools/build.mts $W/mix.ts $W $W/out-short short
    python -I tools/preview.py $W/out-short          # out-short-preview.wav

Build versions side by side (`&` and `wait`); each takes under a minute.

### Styles

Work from what makes the style, never from a tune: nobody else's melody, riff, lyric or sample.

- **House**, 118 to 126: kick on every beat, clap on 2 and 4, off-beat open hat, piano stabs, bass on the off-beats,
  builds with a snare roll and the lows taken out, an empty last beat before the drop.
- **Space disco**, 104 to 114: four on the floor, octave bass with slides and ghost notes, clav, string machine, arpeggio
  through a slow phaser, congas and cowbell, a weightless middle.
- **Madchester**, 96 to 112: a shuffled breakbeat (swung sixteenths, ghost snares, kick just off the 1's repeats),
  tambourine on every eighth, a round funky bass loop, wah guitar chops, Hammond or Italo piano, long drones, loose and
  hazy, the voice half-buried in reverb, the groove running on through everything.
- **Four Tet**, 118 to 130 or half that: a short loop of something plucked (harp, bells, kalimba, thumbed guitar) that
  changes very slowly, steps that repeat out of phase (a loop of 12 or 14 against 16), a dry shuffled garage beat with soft
  kicks and rim clicks, warm sub, tiny chopped syllables of the voice used as an instrument and hardly any whole lines,
  one long filter or swell for the drama.

## 5. Check, every time

- `build.mts` must say OPENS CLEANLY. Its loudest scene with the voice should peak 0.5 to 0.7 (`preview.py`), the voice
  about 7 dB under the music where both sound, its reverb about 14 dB under it, and the top end near -22 dB.
- Balance before levels: the bass and the kick lead in anything danced to. The first mix of a remix has had a wah guitar
  or the drums twice as loud as the bass. A lane's `gain` stops at 2, after `level`: raise `level` and lower the others.
- `(no recording found)` beside a lane means the preview plays the wrong sound there, not the project.
- The regular version: the same length as the recording within a bar or two, and the right chord under each bar.
- Hear what the vocoder says, every time, and change the words if a mishearing could be offensive: "they're not human"
  was heard as a slur, "they are not human" word for word. Bright presets (`pluck-pro`) push the top end over by 7 dB.
- `python -I tools/hear.py <models>/whisper $W/out-short-robot-drop.wav` must come close to the vocoder's words.
- The words of a new cut: read its text in what `vocals.py` prints, and look at any marked as stretched a lot.

Deliver, for each version, `<song>-<style>.json` and `-preview.wav` (or `-master` and an MP3 of it), and one
`-lyrics.txt`, in that song's folder inside the folder in Downloads the owner keeps this work in (one folder for the
band, one for each song, a folder for each version and one for earlier versions). In the summary: what was
found (key, tempo, form), what each version does, what is a guess, how to open it (Project → Import Project, then Song,
then Play), and that it is not verified by ear.
