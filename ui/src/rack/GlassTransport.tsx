import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePlayhead } from '../hooks/usePlayhead';
import { barSteps, beatStarts } from '../services/patternLength';

// The bar and beat being played, for the Glass look's top bar. It renders on a beat, not on every step.
export function BarReadout({ signature, playing }: { signature: string; playing: boolean }) {
  const at = usePlayhead('fx', (step) => {
    const now = playing ? Math.max(0, step) : 0, bar = barSteps(signature);
    return `${Math.floor(now / bar) + 1}.${Math.max(1, beatStarts(signature).filter(start => start <= now % bar).length)}`;
  });
  return (
    <div className="tempo-led bar-readout" title="The bar and beat of the scene that is playing">
      <span className="tempo-led-label">Bar</span>
      <span className="tempo-led-value">{at}</span>
    </div>
  );
}

// The count-in's length and the click's level, set once and seldom touched, behind a small button.
export function MetronomeMore({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => { if (!rootRef.current?.contains(event.target as Node)) setOpen(false); };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);
  return (
    <div className="rack-menu metronome-more" ref={rootRef}>
      <button ref={buttonRef} className="rack-btn" aria-expanded={open} aria-label="Click level and count-in length" title="Click level and count-in length" onClick={() => setOpen(value => !value)}>▾</button>
      {open && <div className="metronome-panel" role="group" aria-label="Click and count-in settings">{children}</div>}
    </div>
  );
}
