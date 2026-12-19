import { useMemo, useSyncExternalStore } from 'react';
import { guestInputs } from '../services/guestInput';
import { guestNotes } from '../services/guestNotes';

// Which guest each handed-over voice is with, by the guest's name (services/guestInput). A unit
// shows it so that a person knows why the voice is not in the mix. Renders only when that changes.
// A lane whose notes a guest plays (services/guestNotes) is marked the same way: it too is heard through the guest.
const subscribe = (listener: () => void) => { const stops = [guestInputs.subscribe(listener), guestNotes.subscribe(listener)]; return () => stops.forEach(stop => stop()); };
const snapshot = () => JSON.stringify(Object.fromEntries([
  ...guestInputs.all().map(entry => [entry.source, entry.guestName]),
  ...guestNotes.played().map(source => [source, guestNotes.player(source)!.guestName]),
]));

export function useHandOvers(): Record<string, string> {
  const text = useSyncExternalStore(subscribe, snapshot);
  return useMemo(() => JSON.parse(text) as Record<string, string>, [text]);
}

// The guest one voice is with, or null while it is in the mix.
export function useHandedTo(source: string): string | null {
  return useSyncExternalStore(subscribe, () => guestInputs.get(source)?.guestName ?? guestNotes.player(source)?.guestName ?? null);
}
