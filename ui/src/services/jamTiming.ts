// Where a note played by hand in a live session sounds, when it is snapped to the beat. Everyone's
// transport counts the same ticks (a tick is a 32nd note), so a note says which sixteenth it landed on,
// and whoever hears of it before then plays it there. Before it did, each browser rounded up from when
// the note reached it, and one played just before a sixteenth was heard on that one by some and on the
// next by others.

// A note that reaches someone this little after its sixteenth plays at once: nearer to where it
// belongs than the next one is.
export const JAM_LATE_SECONDS = 0.03;
// A note is played less than a sixteenth (two ticks) before the one it lands on. One said to be much
// further ahead is counted on other music than this browser's.
const MOST_AHEAD = 4;

// The first sixteenth at or after a moment, in ticks. Music that has not begun starts on the first.
export const nextSixteenth = (ticks: number) => Math.max(0, Math.ceil(ticks / 2 - 1e-6) * 2);

// How long, in seconds, someone else's note waits here: for the sixteenth it landed on, or if that has
// gone, or it did not say, for the next one here.
export function jamWait(ticks: number, tickSeconds: number, landed?: number): number {
  const next = (nextSixteenth(ticks) - ticks) * tickSeconds;
  if (landed === undefined) return next;
  const ahead = landed - ticks;
  if (ahead > MOST_AHEAD) return next;
  if (ahead >= 0) return ahead * tickSeconds;
  return -ahead * tickSeconds <= JAM_LATE_SECONDS ? 0 : next;
}
