import test from 'node:test';
import assert from 'node:assert/strict';
import { MANUAL } from '../src/services/manual.ts';
import { entryText, searchManual } from '../src/services/helpSearch.ts';
import { UNIT_HELP } from '../src/rack/UnitHelp.tsx';

const found = (query: string) => searchManual(MANUAL, query).map(section => [section.id, section.entries.map(entry => entry.title)] as const);

test('the manual is whole: ids and titles of their own, something said in every entry, and bold marks in pairs', () => {
  assert.equal(new Set(MANUAL.map(section => section.id)).size, MANUAL.length);
  assert.equal(new Set(MANUAL.map(section => section.title)).size, MANUAL.length);
  for (const section of MANUAL) {
    assert.match(section.id, /^help-[a-z]+$/);
    assert.ok(section.entries.length > 0, section.title);
    assert.equal(new Set(section.entries.map(entry => entry.title)).size, section.entries.length, `${section.title}: no title twice`);
    for (const entry of section.entries) {
      assert.ok(entryText(entry).trim(), `${section.title}: ${entry.title}`);
      for (const text of [entry.text, ...(entry.steps ?? [])]) assert.equal(text.split('**').length % 2, 1, `${entry.title}: ${text}`);
    }
  }
});

test('every unit\'s Help button has its section', () => {
  for (const id of Object.values(UNIT_HELP)) assert.ok(MANUAL.some(section => section.id === id), id);
});

test('a search shows only the entries that answer it', () => {
  const tempo = found('slow tempo');
  assert.deepEqual(tempo.find(([id]) => id === 'help-how')?.[1], ['Slow down or speed up during a scene']);
  assert.deepEqual(tempo.find(([id]) => id === 'help-scenes')?.[1], ['Tempo and To']);
  assert.deepEqual(found('tresillo'), [['help-drums', ['Pattern tools']]]);
  assert.deepEqual(found('zebra'), []);
  assert.equal(searchManual(MANUAL, '  ').length, MANUAL.length);
});

test('words spread over a section\'s entries keep the whole section', () => {
  const section = { id: 'a', title: 'A', entries: [{ title: 'One', text: 'red' }, { title: 'Two', text: '', steps: ['blue'] }] };
  assert.deepEqual(searchManual([section], 'red blue'), [section]);
  assert.deepEqual(searchManual([section], 'blue')[0].entries.map(entry => entry.title), ['Two']);
});
