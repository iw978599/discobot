// Where a note played in a live session is heard (jamTiming.ts): on the sixteenth it landed on, the
// same one for everyone it reaches in time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JAM_LATE_SECONDS, jamWait, nextSixteenth } from '../src/services/jamTiming.ts';

// 120 beats a minute: a tick is a sixteenth of a second, and a sixteenth note two of them.
const TICK = 1 / 16;
const heardAt = (arrives: number, landed?: number) => arrives + jamWait(arrives, TICK, landed) / TICK;

test('a note lands on the first sixteenth at or after it, and never before the music', () => {
  assert.deepEqual([0, 0.1, 1.9, 2, 2.0000001, 2.1, -3].map(nextSixteenth), [0, 2, 2, 2, 2, 4, 0]);
});

test('without the sixteenth, one note is heard in two places; with it, in one', () => {
  // Played at tick 9, reaching one person 40 ms later and another 80 ms later.
  const arrivals = [9 + 0.04 / TICK, 9 + 0.08 / TICK];
  assert.deepEqual(arrivals.map(at => heardAt(at)), [10, 12], 'as it was: a sixteenth apart');
  const landed = nextSixteenth(9);
  assert.equal(heardAt(arrivals[0], landed), 10);
  assert.ok(Math.abs(heardAt(arrivals[1], landed) - 10) * TICK <= JAM_LATE_SECONDS, 'just late: at once, not a sixteenth on');
  for (let played = 0; played < 8; played += 0.13) for (const trip of [0.01, 0.03, 0.06]) {
    const place = nextSixteenth(played), arrives = played + trip / TICK;
    if (arrives <= place) assert.ok(Math.abs(heardAt(arrives, place) - place) < 1e-6, `${played} after ${trip}`);
  }
});

test('too late for its sixteenth is on the next one here, and a place on other music is not believed', () => {
  assert.equal(heardAt(11, 10), 12);
  assert.equal(heardAt(11, 400), 12);
  assert.equal(heardAt(400.5, 10), 402);
});
