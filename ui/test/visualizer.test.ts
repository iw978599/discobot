// The pop-out visualizer's arithmetic (services/visualizer.ts). The pictures themselves are not tested: they are seen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BeatFeel, FallingBars, VISUALIZER_MODES, nextMode, spectrumBands } from '../src/services/visualizer.ts';

test('the spectrum is gathered into bands spaced as the ear hears them, each 0 to 1', () => {
  const spectrum = new Float32Array(1024).fill(-120);
  // A loud tone near 1 kHz at 48 kHz: bin 1000 / 24000 * 1024.
  spectrum[43] = -20;
  const bands = spectrumBands(spectrum, 48000, 32);
  assert.equal(bands.length, 32);
  assert.ok(bands.every(level => level >= 0 && level <= 1));
  const loudest = bands.indexOf(Math.max(...bands));
  assert.ok(loudest > 12 && loudest < 20, `1 kHz lands in the middle bands, not band ${loudest}`);
  assert.equal(bands.filter(level => level > 0).length, 1, 'and only there');
});

test('bars jump up at once and fall slowly, and a peak hangs before it drops', () => {
  const bars = new FallingBars(1, 0.5, 1);
  bars.update([0.8], 0.016);
  assert.equal(bars.bars[0], 0.8);
  bars.update([0], 0.1);
  assert.ok(Math.abs(bars.bars[0] - 0.7) < 1e-9, 'falling at its own pace');
  assert.equal(bars.peaks[0], 0.8, 'the peak hangs');
  for (let i = 0; i < 6; i++) bars.update([0], 0.1);
  assert.ok(bars.peaks[0] < 0.8 && bars.peaks[0] >= bars.bars[0], 'then drops, never below the bar');
});

test('a beat is a jump in the bass over its average, and two are never closer than the gap, so nothing strobes', () => {
  const beat = new BeatFeel(0.28);
  for (let i = 0; i < 30; i++) beat.update(0.2, 0.016);
  assert.equal(beat.update(0.9, 0.016), true);
  assert.equal(beat.pulse, 1);
  assert.equal(beat.update(0.95, 0.016), false, 'not again at once');
  let beats = 0;
  for (let i = 0; i < 120; i++) if (beat.update(i % 2 ? 0.95 : 0.1, 0.016)) beats++;
  assert.ok(beats <= Math.ceil(120 * 0.016 / 0.28) + 1, `${beats} beats in two seconds of flicker`);
});

test('the arrow keys go round the pictures both ways', () => {
  assert.equal(nextMode(VISUALIZER_MODES[0], -1), VISUALIZER_MODES[VISUALIZER_MODES.length - 1]);
  assert.equal(nextMode(VISUALIZER_MODES[VISUALIZER_MODES.length - 1], 1), VISUALIZER_MODES[0]);
});
