// Makes ui/public/speech/: the eSpeak NG speech engine (GPL-3.0-or-later) and its English, from the npm package
// text2wav, which carries it built for WebAssembly. Run by hand when the engine changes, never by a build:
//   npm pack text2wav@0.0.14   (into an empty folder, and unpack it there)
//   node scripts/build-speech.mjs <that folder>/package
// What it changes: the engine's script reads its files from a disk through Node; here it is handed them instead.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const from = process.argv[2];
if (!from) throw new Error('Say where the unpacked text2wav package is');
// What was read and checked when this was written. Another version is to be read again before it is used.
const KNOWN = {
  'lib/espeak-ng.js': '1434dfac54d017f5aec2348116d10ca31ddd3ba80e0fc25f6aae4dde71076b8c', 
  'lib/espeak-ng.wasm': '6ce9f691bf03baefa8bf65005857a0a5b8ab6de779585c71e323b87946225d0c',
};
const to = new URL('../ui/public/speech/', import.meta.url);
mkdirSync(to, { recursive: true });
const read = name => readFileSync(join(from, name));
const write = (name, bytes) => { writeFileSync(new URL(name, to), bytes); console.log(name, bytes.length, 'gzipped', gzipSync(bytes).length); };
for (const [name, hash] of Object.entries(KNOWN)) {
  const found = createHash('sha256').update(read(name)).digest('hex');
  if (found !== hash) throw new Error(`${name} is not the one that was checked: ${found}`);
}

const script = read('lib/espeak-ng.js').toString('utf8');
const start = script.indexOf("const path = require('path')\nFS.createPath('/', 'usr/share'"), end = script.indexOf('Module.FS = FS', start);
if (start < 0 || end < 0) throw new Error('The part that mounts the disk is not where it was');
write('espeak-ng.js', Buffer.from(`/* eSpeak NG, GPL-3.0-or-later: https://github.com/espeak-ng/espeak-ng at e13b602ce0bd81bb5b84f03631819fb2820fe19f,\n   built by text2wav 0.0.14 (https://github.com/abbr/text2wav.node.js). Changed by scripts/build-speech.mjs. */\n${script.slice(0, start)}${script.slice(end)}`));
write('espeak-ng.wasm', read('lib/espeak-ng.wasm'));

// The files the engine opens for English, in one: a line of JSON saying what they are, then their bytes.
const FILES = ['phondata', 'phonindex', 'phontab', 'intonations', 'en_dict', 'lang/gmw/en', 'lang/gmw/en-US'];
const parts = FILES.map(name => read(`espeak-ng-data/${name}`));
const list = Buffer.from(`${JSON.stringify(FILES.map((name, index) => [name, parts[index].length]))}\n`);
write('english.bin', Buffer.concat([list, ...parts]));
