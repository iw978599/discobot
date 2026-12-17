import { useMemo, useSyncExternalStore } from 'react';
import { automatedValueSource, type AutomationView } from '../services/automationView';

// The value an automated lane parameter has on the step being heard, or null when the knob shows its own. The
// component renders again only when this changes, not on every step.
export function useAutomatedValue(view: AutomationView | null, key: string | undefined): number | null {
  const source = useMemo(() => automatedValueSource(key ? view : null, key ?? ''), [view, key]);
  return useSyncExternalStore(source.subscribe, source.get);
}
