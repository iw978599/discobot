import { useSyncExternalStore } from 'react';
import { lookChoice } from '../services/lookChoice';

// Whether the page is drawn in the Glass look, for the few parts that need other markup for it. What
// only needs another colour or place belongs in glass.css.
export const useGlass = (): boolean => useSyncExternalStore(lookChoice.subscribe, lookChoice.get, () => 'classic') === 'glass';
