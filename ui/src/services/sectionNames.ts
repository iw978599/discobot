// The sound editor's headings are written as the classic panel prints them, in capitals. The Glass
// look prints in sentence case, where the short forms have room to be words.
const WORDS: Record<string, string> = {
  OSC: 'Oscillator 1', 'OSC 2': 'Oscillator 2', 'FILTER MOD': 'Filter modulation', 'FILTER ENV': 'Filter envelope',
  'ENV A': 'Envelope A', 'ENV B': 'Envelope B',
};
const KEPT = /^(FM|FX|LFO|EQ|[AB]|\d+)$/;

export const sentenceName = (name: string): string => WORDS[name]
  ?? name.split(' ').map((word, index) => (KEPT.test(word) ? word : index === 0 ? word[0] + word.slice(1).toLowerCase() : word.toLowerCase())).join(' ');
