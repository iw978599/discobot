import test from 'node:test';
import assert from 'node:assert/strict';
import { SYNTH_MODELS } from '../src/synthModels.ts';
import { DRUM_KITS } from '../src/services/drumKits.ts';
import { createBuiltInPresets } from '../src/services/builtInPresets.ts';
import { BUILT_IN_WAVES } from '../src/services/builtInWaves.ts';
import { CHORUS_PRESETS, DELAY_PRESETS, DRIVE_PRESETS, PHASER_PRESETS, REVERB_PRESETS } from '../src/services/effectPresets.ts';
import { laneSound } from '../src/services/lanes.ts';
import { SAMPLE_SONGS } from '../src/services/sampleSongs.ts';
import { STARTERS } from '../src/services/starters.ts';

// The owner decided on 2026-12-23, before selling the app, that nothing it shows names another
// maker or its products. Ids keep the old names, so saved projects open as they were.
const MAKERS = /roland|moog|korg|yamaha|oberheim|linn|sequential|prophet|juno|jupiter|\bdx-?7\b|\btb-?303\b|\bsh-?101\b|\btr-?[0-9]{3}\b|\bms-?20\b|\bcs-?80\b|\bm1\b|\bd-?50\b|wavestation|virus|odyssey|polysix|pro-one|ob-xa|jp-8000|mono\/poly|steinway|kawai|electro-harmonix|memory man|small stone|big muff|\bmxr\b|phase 90|ibanez|tube screamer|\brat\b|space echo|dimension d|clavinet|rhodes|wurlitzer|hammond|mellotron|leslie/i;

test('no model, kit, preset, recording, effect preset, song or starting beat shows a maker\'s name', () => {
  const shown = [
    ...SYNTH_MODELS.flatMap(model => [model.name, model.subtitle]),
    ...DRUM_KITS.map(kit => kit.name),
    ...createBuiltInPresets().map(preset => preset.name),
    ...BUILT_IN_WAVES.map(wave => wave.name),
    ...SAMPLE_SONGS.flatMap(song => [song.name, song.hint, ...song.lanes.map(lane => lane.name)]),
    ...STARTERS.map(starter => starter.name),
    ...[CHORUS_PRESETS, DELAY_PRESETS, DRIVE_PRESETS, PHASER_PRESETS, REVERB_PRESETS].flat().flatMap(preset => [preset.name, preset.title]),
  ];
  assert.deepEqual(shown.filter(name => MAKERS.test(name)), []);
});

test('a lane saved with a preset\'s old name is shown its new one', () => {
  assert.equal(laneSound('generic', 'Generic', 'Steinway Grand Piano'), 'Concert Grand Piano');
  assert.equal(laneSound('generic', 'Generic', 'Kawai Grand Piano'), 'Bright Grand Piano');
  assert.equal(laneSound('generic', 'Generic', 'My Own Sound'), 'My Own Sound');
  assert.equal(laneSound('juno-106', 'Chorus Poly', 'Juno Keys'), 'Chorus Poly');
});
