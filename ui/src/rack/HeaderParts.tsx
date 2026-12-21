import { useState, useCallback, useRef, useEffect, useMemo, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import Dialog from './Dialog';
import { useGlass } from '../hooks/useLook';
import { helpCount, searchManual } from '../services/helpSearch';
import { MANUAL } from '../services/manual';

// Tap tempo: the taps, the Shift+T key, and the flash the display gives each one. It is apart
// from the display because a narrow screen puts the Tap button somewhere else.
export function useTapTempo(onChange: (bpm: number) => void) {
  const tapTimesRef = useRef<number[]>([]);
  const [tapFlash, setTapFlash] = useState(false);

  const handleTap = useCallback(() => {
    const now = performance.now();
    const taps = tapTimesRef.current;
    taps.push(now);

    if (taps.length > 8) taps.shift();

    if (taps.length >= 2) {
      const intervals: number[] = [];
      for (let i = 1; i < taps.length; i++) {
        intervals.push(taps[i] - taps[i - 1]);
      }
      intervals.sort((a, b) => a - b);
      const mid = Math.floor(intervals.length / 2);
      const trimmed = intervals.length > 2
        ? intervals.slice(Math.max(0, mid - 1), mid + 1)
        : intervals;
      const avgInterval = trimmed.reduce((a, b) => a + b, 0) / trimmed.length;
      const bpm = Math.round(60000 / avgInterval);
      if (bpm >= 20 && bpm <= 400) {
        onChange(bpm);
      }
    }

    setTapFlash(true);
    setTimeout(() => setTapFlash(false), 100);

    if (taps.length > 1) {
      const lastInterval = taps[taps.length - 1] - taps[taps.length - 2];
      if (lastInterval > 3000) {
        tapTimesRef.current = [now];
      }
    }
  }, [onChange]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Plain T is a note on the computer-keyboard piano.
      if (event.key.toLowerCase() === 't' && event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const target = event.target as HTMLElement | null;
        if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
        event.preventDefault();
        handleTap();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTap]);

  return { tap: handleTap, flash: tapFlash };
}

export function TapButton({ onTap }: { onTap: () => void }) {
  return (
    <button className="rack-btn tap-tempo-btn" onClick={onTap} title="Tap Tempo (Shift+T)">
      {useGlass() ? 'Tap' : 'TAP'}
    </button>
  );
}

// `onTap` puts the Tap button beside the display; without it the display stands alone.
// `clock`: the tempo is another device's MIDI clock's, followed; it is shown, and cannot be typed.
export function TempoDisplay({ tempo, onChange, flash, onTap, clock = false }: { tempo: number; onChange: (bpm: number) => void; flash: boolean; onTap?: () => void; clock?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(tempo));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setValue(String(tempo));
  }, [tempo, editing]);

  useEffect(() => {
    if (editing && inputRef.current) inputRef.current.select();
  }, [editing]);

  const commit = () => {
    const bpm = parseInt(value, 10);
    if (!isNaN(bpm) && bpm >= 20 && bpm <= 400) onChange(bpm);
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        className="tempo-led-input"
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false); }}
        autoFocus
      />
    );
  }

  return (
    <div className="tempo-display-group">
      <div className={`tempo-led ${flash ? 'tap-flash' : ''}`} onClick={() => { if (!clock) setEditing(true); }} title={clock ? 'Following another device\'s MIDI clock' : undefined}>
        <span className="tempo-led-label">{clock ? 'CLOCK' : 'BPM'}</span>
        <span className="tempo-led-value">{String(tempo).padStart(3, ' ')}</span>
      </div>
      {onTap && <TapButton onTap={onTap} />}
    </div>
  );
}

// `at` is the id of the section to open at, for Help asked for from one unit of the rack.
export function HelpModal({ open, at, onClose, onWalkthrough, onShortcuts }: { open: boolean; at?: string | null; onClose: () => void; onWalkthrough: () => void; onShortcuts: () => void }) {
  if (!open) return null;
  return <HelpContent at={at ?? null} onClose={onClose} onWalkthrough={onWalkthrough} onShortcuts={onShortcuts} />;
}

// The manual's bold marks, drawn: `**Play All**`.
const marked = (text: string) => text.split('**').map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part));

function HelpContent({ at, onClose, onWalkthrough, onShortcuts }: { at: string | null; onClose: () => void; onWalkthrough: () => void; onShortcuts: () => void }) {
  const [query, setQuery] = useState('');
  const bodyRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const contentsRef = useRef<HTMLElement>(null);
  const found = useMemo(() => searchManual(MANUAL, query), [query]);

  const jump = (id: string) => {
    const section = bodyRef.current?.querySelector<HTMLElement>(`#${id}`);
    section?.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: 'start' });
  };
  // A heading is not a Tab stop, so Tab from one would leave the dialog: it goes back to the list.
  const back = (event: ReactKeyboardEvent<HTMLHeadingElement>, id: string) => {
    if (event.key !== 'Tab') return;
    event.preventDefault();
    // Kept from the dialog's own Tab handling, which would see the list's last button focused and wrap to the first.
    event.stopPropagation();
    contentsRef.current?.querySelector<HTMLElement>(`[data-section="${id}"]`)?.focus();
  };
  const clear = () => {
    setQuery('');
    searchRef.current?.focus();
  };
  // Opened at a section: its heading takes the keyboard from the button the dialog gave it to,
  // whose effect has already run because the dialog is inside this component.
  useEffect(() => {
    if (at) jump(at);
  }, []);

  return (
    <Dialog title="How to use Discobot" closeLabel="Close help" onClose={onClose}>
      <div className="rack-dialog-actions start">
        <button className="rack-btn go" title="A short tour of the rack, one part at a time" onClick={onWalkthrough}>Show the Walkthrough</button>
        <button className="rack-btn" title="Every keyboard shortcut, with a search (Shift + ?)" onClick={onShortcuts}>Keyboard Shortcuts</button>
      </div>
      <div className="account-field help-search">
        <label htmlFor="help-search">Search Help</label>
        <div className="help-search-row">
          <input ref={searchRef} id="help-search" type="text" value={query} autoComplete="off" spellCheck={false} enterKeyHint="search" onChange={(event) => setQuery(event.target.value)} />
          <button className="rack-btn" aria-label="Clear search" disabled={!query} onClick={clear}>Clear</button>
        </div>
        <p className="help-count" role="status">{helpCount(found.length, MANUAL.length, query)}</p>
      </div>
      {found.length > 0 && (
        <nav ref={contentsRef} className="help-contents" aria-label="Help sections">
          {found.map(section => (
            <button key={section.id} className="rack-btn" data-section={section.id} onClick={() => jump(section.id)}>{section.title}</button>
          ))}
        </nav>
      )}
      <div ref={bodyRef} className="help-sections">
        {found.map(section => (
          <section key={section.id} id={section.id}>
            <h3 tabIndex={-1} onKeyDown={(event) => back(event, section.id)}>{section.title}</h3>
            <ul className="help-list">
              {section.entries.map(entry => (
                <li key={entry.title}>
                  <strong className="help-entry">{entry.title}</strong>
                  {entry.text && <span>{marked(entry.text)}</span>}
                  {entry.steps && <ol>{entry.steps.map(step => <li key={step}>{marked(step)}</li>)}</ol>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
