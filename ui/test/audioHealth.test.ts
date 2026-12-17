import test from 'node:test';
import assert from 'node:assert/strict';
import { gapText, playbackSupported, readPlayback, since } from '../src/services/audioHealth.ts';

const stats = (underrunEvents: unknown, underrunDuration: unknown, totalDuration: unknown) => ({ playbackStats: { underrunEvents, underrunDuration, totalDuration } });

test('a context with the browser\'s playback stats reads as gaps, their length and the time played', () => {
  assert.deepEqual(readPlayback(stats(3, 0.012, 61.5)), { underruns: 3, underrunSeconds: 0.012, seconds: 61.5 });
});

test('a context without them, or with anything but counts in them, reads as nothing', () => {
  assert.equal(readPlayback(null), null);
  assert.equal(readPlayback({}), null);
  assert.equal(readPlayback({ playbackStats: null }), null);
  assert.equal(readPlayback(stats('3', 0, 1)), null);
  assert.equal(readPlayback(stats(3, Number.NaN, 1)), null);
  assert.equal(readPlayback(stats(-1, 0, 1)), null);
  assert.equal(readPlayback(stats(2, 0, Number.POSITIVE_INFINITY)), null);
});

test('a browser counts only where its AudioContext has playback stats', () => {
  class Counting { get playbackStats() { return null; } }
  class Plain {}
  assert.equal(playbackSupported({ AudioContext: Counting }), true);
  assert.equal(playbackSupported({ AudioContext: Plain }), false);
  assert.equal(playbackSupported({}), false);
});

test('Clear counts from the reading it was pressed at', () => {
  const at = { underruns: 4, underrunSeconds: 0.02, seconds: 30 };
  assert.deepEqual(since(null, at), at, 'never cleared: everything since the audio started');
  assert.deepEqual(since(at, { underruns: 6, underrunSeconds: 0.03, seconds: 40 }).underruns, 2);
  assert.ok(Math.abs(since(at, { underruns: 6, underrunSeconds: 0.03, seconds: 40 }).underrunSeconds - 0.01) < 1e-12);
  assert.deepEqual(since(at, at), { underruns: 0, underrunSeconds: 0, seconds: 0 });
});

test('a new context, whose counts start again, is counted from nothing', () => {
  const at = { underruns: 4, underrunSeconds: 0.02, seconds: 30 };
  const fresh = { underruns: 1, underrunSeconds: 0.003, seconds: 2 };
  assert.deepEqual(since(at, fresh), fresh);
});

test('the gaps\' length is said as a person reads it', () => {
  assert.equal(gapText(0), 'none');
  assert.equal(gapText(0.0004), 'under 1 ms');
  assert.equal(gapText(0.0123), '12 ms');
  assert.equal(gapText(1.43), '1.4 s');
});
