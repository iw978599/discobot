// Dropouts: the times this browser's audio ran late and played a gap, which is heard as a click or
// crackle. Chrome counts them itself (`AudioContext.playbackStats`, in recent Chrome and Edge) and
// updates the count about once a second; nothing here measures anything of its own. A browser
// without the API has no count, and nothing is shown.

export interface PlaybackReading {
  // Gaps since the context started, and how long they lasted in all, in seconds.
  underruns: number;
  underrunSeconds: number;
  // How long the context has been playing, in seconds.
  seconds: number;
}

const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

export function playbackSupported(scope: { AudioContext?: { prototype: object } } = globalThis as never): boolean {
  const prototype = scope.AudioContext?.prototype;
  return !!prototype && 'playbackStats' in prototype;
}

// What the context's stats say now, or null where there are none to read.
export function readPlayback(context: unknown): PlaybackReading | null {
  const stats = (context as { playbackStats?: Record<string, unknown> } | null)?.playbackStats;
  if (!stats || typeof stats !== 'object') return null;
  const underruns = count(stats.underrunEvents);
  const underrunSeconds = count(stats.underrunDuration);
  const seconds = count(stats.totalDuration);
  if (underruns === null || underrunSeconds === null || seconds === null) return null;
  return { underruns: Math.floor(underruns), underrunSeconds, seconds };
}

// What happened between `from` (when Clear was pressed, or nothing) and `now`. A context made since
// (the browser closed the last one) starts its counts again, so a count lower than the mark means a
// new context, counted from nothing.
export function since(from: PlaybackReading | null, now: PlaybackReading): PlaybackReading {
  if (!from || now.underruns < from.underruns || now.seconds < from.seconds) return now;
  return {
    underruns: now.underruns - from.underruns,
    underrunSeconds: Math.max(0, now.underrunSeconds - from.underrunSeconds),
    seconds: now.seconds - from.seconds,
  };
}

// How long the gaps were in all, as a person reads it: "none", "under 1 ms", "12 ms", "1.4 s".
export function gapText(seconds: number): string {
  if (seconds <= 0) return 'none';
  const ms = seconds * 1000;
  if (ms < 1) return 'under 1 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

// Whether the ends of notes are being cut short because this computer cannot keep up (the watchdog in
// engine/src/synth/LaneHost.ts says so), for the mixer to show. Outside React, like the playhead.
let short = false;
const listeners = new Set<() => void>();
export const shortTails = {
  set(value: boolean) { if (short !== value) { short = value; listeners.forEach(listener => listener()); } },
  get: () => short,
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
};
