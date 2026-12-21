// How the rack is drawn: this browser's choice, never the project's. Classic is the look the rack has
// always had, and the default; Glass is the style book's (docs/agents/style-book.md): painted panels, and
// dark glass behind everything that lights up. `data-look="glass"` on the page's root element is what
// every Glass rule in glass.css is scoped under, and Classic sets nothing. It is apart from the layout
// (rack or desk) and the colour scheme: each of those works in either look.
import { showBarColour } from './colourScheme';

export type LookId = 'classic' | 'glass';

const KEY = 'discobot_look_v1';

export const asLook = (value: unknown): LookId | null => (value === 'classic' || value === 'glass' ? value : null);

export function storedLook(): LookId {
  try { return asLook(localStorage.getItem(KEY)) ?? 'classic'; } catch { return 'classic'; }
}

function show(choice: LookId) {
  if (typeof document === 'undefined') return;
  if (choice === 'glass') document.documentElement.dataset.look = 'glass';
  else delete document.documentElement.dataset.look;
  showBarColour();
}

let current: LookId = 'classic';
const listeners = new Set<() => void>();

// Puts the stored choice on the page. Run once, before the first render.
export function startLook() {
  current = storedLook();
  show(current);
}

export const lookChoice = {
  get: () => current,
  set(choice: LookId) {
    current = choice;
    try { localStorage.setItem(KEY, choice); } catch { /* shown, not kept */ }
    show(choice);
    listeners.forEach(listener => listener());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
