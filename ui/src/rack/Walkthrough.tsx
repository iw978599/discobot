import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { accountsEnabled } from '../services/account';
import { asRackUnit, type RackUnit } from '../services/rackView';

interface Stop {
  // What to light up. Several matches are lit as one area; none, and the card stands alone.
  target: string;
  title: string;
  text: string;
}

// On a narrow screen the top bar is one line, and the rest of it is in the sheet its last button
// raises. A stop about something in there lights that button and says the thing is under it:
// the sheet is a dialog of its own, and the tour does not open one over itself.
const MORE = '.transport .more-button';

// In the order the rack is read, top to bottom, then back up to the menus. The account stop
// says what is true for whoever is looking, and is left out of a build that has no accounts.
// The desk layout says where its tracks are and how one is opened; on a phone its units are in a sheet that
// the card would lie over, so there one stop stands for them all.
const stopsFor = (signedIn: boolean, narrow: boolean, desk: boolean): Stop[] => [
  {
    target: '.tempo-display-group, .play-all-button', title: 'Play and tempo',
    text: narrow
      ? 'Play All starts every lane and the drums together. Tap the BPM display to type a tempo. Tap, for tapping one in, is under the last button on this line.'
      : 'Play All starts every lane and the drums together. Click the BPM display to type a tempo, or tap one in with Tap.',
  },
  { target: '.song-module', title: 'Scenes and song', text: 'A scene is one pattern of everything: every lane and the drum grid. Add more scenes, then put them in order as a song with + Add. A scene can have a time signature and a tempo of its own, and can slow down or speed up as it plays.' },
  ...(desk ? [{
    target: '.desk-tracks', title: 'The tracks',
    text: narrow
      ? 'Every lane and the drums, with their steps: tap a step to fill it. Tap a track\'s name to open it in a sheet, with its notes and its sound, and tabs for the mixer and the effects.'
      : 'Every lane and the drums, with their steps: click a step to fill it. Click a track\'s name to open it in the dock below, which also has tabs for the mixer and the effects.',
  }] : []),
  ...(desk && narrow ? [] : [
  { target: '.synth-module[aria-label="Synth 1 module"] .step-row', title: 'A lane\'s steps', text: 'Each synth lane is a row of steps. Select a step, then play a key to put a note on it. Click the lane\'s name to open it for editing. The row under the steps is automation: a knob that moves as the pattern plays.' },
  { target: '.synth-controls-panel', title: 'The sound editor', text: 'This is the open lane\'s editor. It has two levels. Notes is what the lane plays: the keyboard and the piano roll. Sound is what it sounds like: the model, the presets, and a page for each part of the sound. A lane can have another sound in one scene, with This scene.' },
  { target: '.drum-grid', title: 'The drum grid', text: 'Click cells to add hits. The strip under the grid edits the drum and the step you last touched. + Row adds a row for another sound.' },
  { target: '.mixer-unit', title: 'The mixer', text: 'Every level in one place: the lanes, the drums, the effects coming back and the main volume, each with M to mute and S to solo where it has them.' },
  { target: '.effects-unit', title: 'Effects', text: 'The effects are shared by the whole rack. Each lane and the drums have sends that set how much of them goes through.' },
  ]),
  ...(narrow ? [
    { target: MORE, title: 'Project and Export', text: 'This button opens everything that is not on this line. Project has all your projects, earlier versions, share links, live sessions, imports, colours and layouts. In a live session you can lock a lane or the drums while you work on them. Export downloads the open scene or the whole song as audio or MIDI.' },
    ...(!accountsEnabled ? [] : [signedIn
      ? { target: MORE, title: 'Your account', text: 'Your account is under the same button. Projects you make while signed in are kept in it and follow you to any browser you sign in on. This walkthrough can be shown again from there.' }
      : { target: MORE, title: 'An account, if you want one', text: 'Sign In is under the same button. Everything works without an account. With one, the projects you make are kept in it and follow you to any browser you sign in on.' }]),
    { target: MORE, title: 'Help', text: 'The ? button, under the same button, opens the manual: search it for anything you want to do. It lists the keyboard shortcuts and can show this walkthrough again. The small ? on each part of the rack opens it there.' },
  ] : [
    { target: '.transport .rack-menu', title: 'Project and Export', text: 'Project has all your projects, earlier versions, share links, live sessions, imports, colours and layouts. In a live session you can lock a lane or the drums while you work on them. Export downloads the open scene or the whole song as audio or MIDI.' },
    ...(!accountsEnabled ? [] : [signedIn
      ? { target: '.account-button', title: 'Your account', text: 'Projects you make while signed in are kept in your account and follow you to any browser you sign in on. This walkthrough can be shown again from here.' }
      : { target: '.account-button', title: 'An account, if you want one', text: 'Everything works without an account. With one, the projects you make are kept in it and follow you to any browser you sign in on.' }]),
    { target: '.transport [aria-label="Help"]', title: 'Help', text: 'The ? button opens the manual: search it for anything you want to do. It lists the keyboard shortcuts and can show this walkthrough again. The small ? on each part of the rack opens it there.' },
  ]),
];

const GAP = 12;
// At this width and below the card sits along the bottom of the screen instead of beside its target.
const NARROW = 640;

interface Placement { spot: CSSProperties | null; card: CSSProperties }

interface WalkthroughProps {
  onClose: () => void;
  signedIn: boolean;
  // Whether the top bar is the one line a narrow screen has.
  narrow: boolean;
  // Whether the desk layout is on.
  desk: boolean;
  // On a screen that shows one unit of the rack at a time: the unit on show, and how to show
  // another. The tour turns to the unit each stop is in, so no stop is about something out of sight.
  unit?: RackUnit;
  onUnit?: (unit: RackUnit) => void;
}

// A tour of the rack: one part is lit at a time and a card explains it. Escape or Skip ends it.
export default function Walkthrough({ onClose, signedIn, narrow, desk, unit, onUnit }: WalkthroughProps) {
  const [index, setIndex] = useState(0);
  const [placement, setPlacement] = useState<Placement>({ spot: null, card: {} });
  const cardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const unitRef = useRef(onUnit);
  unitRef.current = onUnit;
  // Settled when the tour starts, so signing in or out part-way does not change how many stops there are.
  const stops = useRef(stopsFor(signedIn, narrow, desk)).current;
  const stop = stops[index], last = index === stops.length - 1;

  const place = useCallback((scroll: boolean) => {
    const width = window.innerWidth, height = window.innerHeight, narrow = width <= NARROW;
    const cardWidth = cardRef.current?.offsetWidth ?? 0, cardHeight = cardRef.current?.offsetHeight ?? 0;
    const alongBottom: CSSProperties = { left: GAP, right: GAP, bottom: GAP, width: 'auto' };
    const targets = Array.from(document.querySelectorAll<HTMLElement>(stop.target)).filter(element => element.getClientRects().length > 0);
    if (targets.length === 0) {
      setPlacement({ spot: null, card: narrow ? alongBottom : { top: Math.max(GAP, (height - cardHeight) / 2), left: Math.max(GAP, (width - cardWidth) / 2) } });
      return;
    }
    const measure = () => {
      const rects = targets.map(element => element.getBoundingClientRect());
      return {
        top: Math.min(...rects.map(rect => rect.top)), bottom: Math.max(...rects.map(rect => rect.bottom)),
        left: Math.min(...rects.map(rect => rect.left)), right: Math.max(...rects.map(rect => rect.right)),
      };
    };
    // The page is the scrolling area and the transport bar stays at its top, over whatever is scrolled under it.
    const page = document.querySelector<HTMLElement>('.rack-page');
    const inBar = targets[0].closest('.rack-unit.transport') !== null;
    const bar = inBar ? 0 : page?.querySelector('.rack-unit.transport')?.getBoundingClientRect().bottom ?? 0;
    // In the desk's dock a unit scrolls by itself: its part is brought to the top of what scrolls it, and is lit
    // only as far as it shows there.
    let scroller = desk ? targets[0].parentElement : null;
    while (scroller && scroller !== page && !(scroller.scrollHeight > scroller.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    if (scroller === page) scroller = null;
    if (scroll && scroller) scroller.scrollTop += targets[0].getBoundingClientRect().top - scroller.getBoundingClientRect().top - GAP;
    let area = measure();
    if (scroller) {
      const box = scroller.getBoundingClientRect();
      area = { ...area, top: Math.max(area.top, box.top), bottom: Math.max(Math.min(area.bottom, box.bottom), box.top) };
    }
    if (scroll && page && !scroller) {
      if (!inBar && (area.top < bar + GAP || area.bottom > height - cardHeight - GAP * 2)) page.scrollTop += area.top - bar - GAP;
      if (area.left < GAP || area.right > width - GAP) page.scrollLeft += area.left - GAP;
      area = measure();
    }
    const top = Math.max(area.top - 4, bar), bottom = Math.min(area.bottom + 4, height);
    const below = area.bottom + GAP, above = area.top - GAP - cardHeight;
    setPlacement({
      spot: { top, left: area.left - 4, width: area.right - area.left + 8, height: Math.max(0, bottom - top) },
      card: narrow ? alongBottom : {
        top: below + cardHeight <= height - GAP ? below : above >= bar + GAP ? above : Math.max(GAP, height - cardHeight - GAP),
        left: Math.max(GAP, Math.min(area.left, width - cardWidth - GAP)),
      },
    });
    // Placed again when the unit on show changes: the stop's part has only then come on screen.
  }, [stop.target, unit, desk]);

  // Before the stop is placed, so the turn to its unit and the placing reach the screen together.
  useLayoutEffect(() => {
    const home = asRackUnit(document.querySelector<HTMLElement>(stop.target)?.closest<HTMLElement>('[data-unit]')?.dataset.unit);
    if (home) unitRef.current?.(home);
  }, [stop.target]);

  useLayoutEffect(() => {
    place(true);
    nextRef.current?.focus({ preventScroll: true });
  }, [place]);

  useEffect(() => {
    const page = document.querySelector('.rack-page');
    const again = () => place(false);
    window.addEventListener('resize', again);
    page?.addEventListener('scroll', again);
    return () => {
      window.removeEventListener('resize', again);
      page?.removeEventListener('scroll', again);
    };
  }, [place]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    // A dialog that closed to make way for the tour has just handed focus back to its button,
    // which also scrolls that button into view. Both are put right here, after it.
    place(true);
    nextRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); }
      else if (event.key === 'ArrowRight') setIndex(current => Math.min(stops.length - 1, current + 1));
      else if (event.key === 'ArrowLeft') setIndex(current => Math.max(0, current - 1));
      if (event.key !== 'Tab') return;
      const items = Array.from(cardRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') || []);
      const first = items[0], end = items[items.length - 1], active = document.activeElement;
      if (!cardRef.current?.contains(active)) { event.preventDefault(); first?.focus(); }
      else if (event.shiftKey && active === first) { event.preventDefault(); end?.focus(); }
      else if (!event.shiftKey && active === end) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previous?.focus();
    };
  }, []);

  return (
    <>
      <div className={`tour-shade ${placement.spot ? '' : 'dark'}`} role="presentation" />
      {placement.spot && <div className="tour-spot" style={placement.spot} />}
      <div ref={cardRef} className="tour-card" role="dialog" aria-modal="true" aria-label="Walkthrough" style={placement.card}>
        <span className="tour-count">Step {index + 1} of {stops.length}</span>
        <h2>{stop.title}</h2>
        <p aria-live="polite">{stop.text}</p>
        <div className="tour-actions">
          {!last && <button className="rack-btn tour-skip" onClick={onClose}>Skip</button>}
          <button className="rack-btn" disabled={index === 0} onClick={() => setIndex(index - 1)}>Back</button>
          <button ref={nextRef} className="rack-btn go" onClick={last ? onClose : () => setIndex(index + 1)}>{last ? 'Done' : 'Next'}</button>
        </div>
      </div>
    </>
  );
}
