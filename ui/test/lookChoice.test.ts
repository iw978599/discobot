import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { asLook, lookChoice, startLook, storedLook } from '../src/services/lookChoice.ts';
import { dialHome, litArc } from '../src/services/glassDial.ts';
import { sentenceName } from '../src/services/sectionNames.ts';

const store = new Map<string, string>();
const root = { dataset: {} as Record<string, string> };
const bar = { content: '', setAttribute(_: string, value: string) { bar.content = value; } };
Object.assign(globalThis, {
  localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } },
  document: { documentElement: root, querySelector: () => bar },
});

test('Classic is the default and sets nothing; Glass is kept, shown and told to whoever listens', () => {
  for (const bad of ['', 'Glass', 'new', null, undefined, 3, {}]) assert.equal(asLook(bad), null);
  startLook();
  assert.equal(lookChoice.get(), 'classic');
  assert.equal('look' in root.dataset, false);
  const classicBar = bar.content;
  let heard = 0;
  const stop = lookChoice.subscribe(() => { heard += 1; });
  lookChoice.set('glass');
  assert.deepEqual([root.dataset.look, storedLook(), heard], ['glass', 'glass', 1]);
  assert.notEqual(bar.content, classicBar, 'the browser\'s own bar follows the look');
  startLook();
  assert.equal(root.dataset.look, 'glass', 'a reload keeps it');
  lookChoice.set('classic');
  stop();
  assert.equal('look' in root.dataset, false);
  assert.equal(bar.content, classicBar);
});

test('a knob\'s ring is lit from its left end, or from the middle where nothing is in the middle', () => {
  assert.equal(litArc(0), '0 0.00 0.00 400');
  assert.equal(litArc(1), '0 0.00 270.00 400');
  assert.equal(dialHome(0, 1), 0);
  assert.equal(dialHome(20, 20000), 0);
  assert.equal(dialHome(-1, 1), 0.5);
  assert.equal(litArc(0.5, 0.5), '0 135.00 0.00 400');
  assert.equal(litArc(0.25, 0.5), '0 67.50 67.50 400');
  assert.equal(litArc(0.75, 0.5), '0 135.00 67.50 400');
});

test('headings in capitals are words in the Glass look', () => {
  assert.deepEqual(['OSC 2', 'FM', 'LFO 1 MOD', 'FX SEND A', 'UNISON', 'INSERT DELAY'].map(sentenceName), ['Oscillator 2', 'FM', 'LFO 1 mod', 'FX send A', 'Unison', 'Insert delay']);
});

// The look's colours, read as they are written and measured in each scheme.
const css = readFileSync(new URL('../src/rack/glass.css', import.meta.url), 'utf8');
const block = (selector: string): Record<string, string> => {
  const at = css.indexOf(selector);
  assert.ok(at >= 0, `glass.css has ${selector}`);
  return Object.fromEntries([...css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at)).matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(match => [match[1], match[2].trim()]));
};
const studio = block(':root[data-look="glass"] .rack-page,');
const scheme = (id: string) => (id === 'studio' ? studio : { ...studio, ...block(`:root[data-look="glass"][data-scheme="${id}"] .rack-page`) });
const solid = (colours: Record<string, string>, name: string): string => { const value = colours[name], via = value.match(/^var\((--[\w-]+)\)$/); return via ? solid(colours, via[1]) : value; };
const light = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(unit => (unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4)).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const PAINT = ['--surface-panel', '--surface-inset', '--surface-control'];
const WORDS: Array<[string, string]> = [
  ...PAINT.flatMap(under => ['--text', '--text-plain', '--text-label', '--text-faint'].map(ink => [ink, under] as [string, string])),
  ['--text', '--surface-field'], ['--value', '--surface-display'], ['--text-glass', '--surface-display'], ['--text-glass-faint', '--surface-display'],
  ['--text-on', '--on'], ['--action-text', '--action'], ['--action-text', '--action-hover'], ['--danger-ink', '--danger-surface'], ['--danger-word', '--surface-panel'],
  ...['kick', 'snare', 'clap', 'closed-hat', 'open-hat', 'low-tom', 'high-tom', 'cymbal', 'added'].map(drum => ['--text-on', `--drum-${drum}`] as [string, string]),
];
const SEEN: Array<[string, string]> = [['--focus', '--gap'], ['--focus-glass', '--surface-display'], ['--on', '--surface-well'], ['--on', '--surface-display'], ['--lit', '--surface-display'], ['--edge-on', '--surface-panel'], ['--edge-step', '--surface-display']];

for (const id of ['studio', 'daylight', 'contrast', 'midnight']) {
  test(`${id} in the Glass look: words can be read, on paint and on glass, and lights and rings can be seen`, () => {
    const colours = scheme(id);
    const pair = (a: string, b: string) => contrast(solid(colours, a), solid(colours, b));
    for (const [ink, under] of WORDS) assert.ok(pair(ink, under) >= 4.5, `${ink} on ${under}: ${pair(ink, under).toFixed(2)}`);
    for (const [mark, under] of SEEN) assert.ok(pair(mark, under) >= 3, `${mark} against ${under}: ${pair(mark, under).toFixed(2)}`);
    assert.ok(light(solid(colours, '--surface-display')) < 0.02, 'glass is dark in every scheme');
    assert.ok(css.includes(`:root[data-look="glass"] .rack-page [data-sample="${id}"]`), 'the Colour Scheme dialog has its sample');
  });
}

test('the Glass look gives every name the classic look has', () => {
  const rack = readFileSync(new URL('../src/rack/rack.css', import.meta.url), 'utf8');
  const at = rack.indexOf('.rack-page [data-sample="studio"]');
  const names = [...rack.slice(at, rack.indexOf('}', at)).matchAll(/^\s*(--[\w-]+):/gm)].map(match => match[1]).filter(name => !/^--(plate|side|knobs)$/.test(name));
  assert.deepEqual(names.filter(name => !(name in studio)), []);
});
