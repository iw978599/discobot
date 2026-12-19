import type { ManualEntry, ManualSection } from './manual';

export interface HelpSection {
  id: string;
  title: string;
  text: string;
}

const plain = (text: string) => text.toLowerCase().replace(/\*\*/g, '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

export const helpWords = (query: string) => plain(query).split(' ').filter(Boolean);

// The sections a search leaves on show, in their own order: every word typed must be somewhere
// in the section, in its heading or its text, in any order. Nothing typed leaves them all.
export function matchHelp(sections: readonly HelpSection[], query: string): string[] {
  const words = helpWords(query);
  return sections
    .filter((section) => {
      const text = plain(`${section.title} ${section.text}`);
      return words.every((word) => text.includes(word));
    })
    .map((section) => section.id);
}

export const entryText = (entry: ManualEntry) => [entry.text, ...(entry.steps ?? [])].join(' ');

// The manual as a search leaves it: in each section only the entries with every word typed. A section whose
// words are spread over several of its entries, none with them all, keeps all of them; the rest are left out.
export function searchManual(manual: readonly ManualSection[], query: string): ManualSection[] {
  if (helpWords(query).length === 0) return [...manual];
  return manual.flatMap((section) => {
    const entries = section.entries.filter((entry) => matchHelp([{ id: 'entry', title: entry.title, text: entryText(entry) }], query).length > 0);
    if (entries.length > 0) return [{ ...section, entries }];
    const whole = section.entries.map((entry) => `${entry.title} ${entryText(entry)}`).join(' ');
    return matchHelp([{ id: section.id, title: section.title, text: whole }], query).length > 0 ? [section] : [];
  });
}

export function helpCount(shown: number, total: number, query: string): string {
  const typed = query.trim();
  if (!typed) return '';
  if (shown === 0) return `Nothing in Help matches “${typed}”.`;
  return shown === 1 ? `1 of ${total} sections matches.` : `${shown} of ${total} sections match.`;
}
