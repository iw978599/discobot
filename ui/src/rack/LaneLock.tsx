import { useLayoutEffect, useMemo, useSyncExternalStore, type CSSProperties, type RefObject } from 'react';
import { liveLocks, subscribeLive, type PartLock } from '../services/liveSession';
import type { LockPart } from '../services/lockedParts';

// How a part stands in a live session: null outside one with someone else in it. Renders only when that changes.
export function usePartLock(part: LockPart): PartLock | null {
  const text = useSyncExternalStore(subscribeLive, () => liveLocks.of(part));
  return useMemo(() => (text ? JSON.parse(text) as PartLock : null), [text]);
}

// Who else holds each of these parts, by part; one they do not hold is not in it.
export function useOthersLocks(parts: LockPart[]): Record<LockPart, PartLock> {
  const text = useSyncExternalStore(subscribeLive, () => JSON.stringify(parts.map(part => liveLocks.of(part))));
  const names = parts.join();
  return useMemo(() => Object.fromEntries((JSON.parse(text) as string[]).flatMap((entry, at) => {
    const lock = entry ? JSON.parse(entry) as PartLock : null;
    return lock?.by && !lock.mine ? [[names.split(',')[at], lock]] : [];
  })), [text, names]);
}

export const lockColour = (lock: PartLock | null | undefined) => (lock?.by ? { '--present': `var(--person-${lock.colour})` } as CSSProperties : undefined);

// While `locked`, puts everything in `ref` that matches out of reach of a pointer, the keyboard and a
// screen reader. The controls are many components' own, and some come and go with the page of the
// editor on show, so they are found on the page instead of each being told. What `selector` leaves out
// (the keys, the drums' names, the tabs) goes on working: hearing a locked part changes nothing.
export function useOutOfReach(ref: RefObject<HTMLElement>, locked: boolean, selector: string, which = '') {
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !locked) return;
    const shut = new Set<HTMLElement>();
    const apply = () => root.querySelectorAll<HTMLElement>(selector).forEach((found) => {
      if (!found.inert) { found.inert = true; shut.add(found); }
    });
    apply();
    const watch = new MutationObserver(apply);
    watch.observe(root, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      shut.forEach((found) => { found.inert = false; });
    };
  }, [ref, locked, selector, which]);
}

// The line along the top of a lane or the drums while someone else is in the live session: a button to lock
// it or let it go, or who has it.
export default function LaneLock({ part, about, lock }: { part: LockPart; about: string; lock: PartLock | null }) {
  if (!lock) return null;
  const taken = lock.by !== '' && !lock.mine;
  return (
    <div className="lane-lock" style={lockColour(lock)}>
      {taken
        ? <span className="lane-lock-by" role="status">Locked by {lock.by}</span>
        : (
          <button
            className={`rack-btn ${lock.mine ? 'on' : ''}`}
            aria-pressed={lock.mine}
            aria-label={`Lock ${about}`}
            title={lock.mine ? 'Only you can change this. Press to let the others change it again' : 'Lock this so only you can change it. The others can still hear it and play along'}
            onClick={() => liveLocks.set(part, !lock.mine)}
          >
            {lock.mine ? 'Unlock' : 'Lock'}
          </button>
        )}
      {lock.mine && <span>Only you can change this.</span>}
    </div>
  );
}
