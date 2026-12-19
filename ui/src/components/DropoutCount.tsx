import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { gapText, playbackSupported, shortTails, since, type PlaybackReading } from '../services/audioHealth';
import './DropoutCount.css';

interface DropoutCountProps {
  // What the browser says now, or null before the audio has started.
  read: () => PlaybackReading | null;
}

const READ_EVERY_MS = 1000;

// How many times this browser's audio ran late and played a gap since the audio started or Clear
// was pressed: the crackle a person hears, counted by the browser. This browser's, never saved.
// The browser updates its count once a second, so this reads it as often, and renders only when
// what it shows changes. Nothing is shown in a browser that does not count.
export default function DropoutCount({ read }: DropoutCountProps) {
  const [supported] = useState(() => playbackSupported());
  const mark = useRef<PlaybackReading | null>(null);
  const [shown, setShown] = useState({ count: 0, gaps: 'none' });

  useEffect(() => {
    if (!supported) return undefined;
    const look = () => {
      const now = read();
      if (!now) return;
      const counted = since(mark.current, now);
      const next = { count: counted.underruns, gaps: gapText(counted.underrunSeconds) };
      setShown(previous => (previous.count === next.count && previous.gaps === next.gaps ? previous : next));
    };
    look();
    const timer = window.setInterval(look, READ_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [read, supported]);

  const short = useSyncExternalStore(shortTails.subscribe, shortTails.get);
  const keepingUp = short && <span className="dropouts-tails" role="status" title="This device was falling behind, so the quietest ends of notes are cut short. They ring in full again once it keeps up, and always do in an export">Shortening note tails to keep up</span>;

  if (!supported) return keepingUp || null;
  const clear = () => {
    mark.current = read();
    setShown({ count: 0, gaps: 'none' });
  };
  return (
    <div
      className="dropouts"
      role="group"
      aria-label="Mixer dropouts"
      title="How many times this browser's audio ran late and played a gap since it started or Clear was pressed. A gap is heard as a click or crackle. Counted by the browser; this browser's, never saved."
    >
      <span className="dropouts-label">Dropouts</span>
      <output className="dropouts-figure" aria-label="Mixer dropouts count" data-dropouts={shown.count > 0 ? 'some' : undefined}>{shown.count}</output>
      <span className="dropouts-gaps">Gaps: {shown.gaps}</span>
      <button type="button" className="rack-btn" aria-label="Mixer clear dropouts" onClick={clear}>Clear</button>
      {keepingUp}
    </div>
  );
}
