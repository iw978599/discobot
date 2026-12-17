import test from 'node:test';
import assert from 'node:assert/strict';
import { latencyHint, setSteadyAudio, steadyAudio } from '../src/services/audioLatency.ts';

const storage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  },
});

test('Steadier audio starts off, is this browser\'s, and asks for the playback buffer when on', () => {
  storage.clear();
  assert.equal(steadyAudio(), false);
  assert.equal(latencyHint(steadyAudio()), 'interactive', 'off, the quickest response, as the app has always asked');
  setSteadyAudio(true);
  assert.equal(steadyAudio(), true);
  assert.equal(latencyHint(true), 'playback');
  setSteadyAudio(false);
  assert.equal(steadyAudio(), false);
  assert.equal(storage.size, 0, 'off is stored as nothing');
});

