// Speaks words off the page (services/speech.ts starts it): handed a list of words, a voice and a speed, it answers
// each word's sound. The engine is a program that is run once for each word and writes a WAV to its own memory; it is
// eSpeak NG, GPL-3.0-or-later (docs/BUNDLED_AUDIO.md). Nothing leaves the browser.
importScripts('espeak-ng.js');

let files = null;
const load = () => (files ??= Promise.all(['espeak-ng.wasm', 'english.bin'].map(async (name) => {
  const response = await fetch(name);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
})).then(([wasm, bundle]) => {
  const line = bundle.indexOf(10), list = JSON.parse(new TextDecoder().decode(bundle.subarray(0, line)));
  let at = line + 1;
  return { wasm, data: list.map(([name, length]) => [name, bundle.subarray(at, at += length)]) };
}).catch((error) => { files = null; throw error; }));

function speak({ wasm, data }, text, { voice, speed, pitch }) {
  return new Promise((resolve, reject) => {
    const engine = {
      wasmBinary: wasm,
      arguments: ['-v', voice, '-s', String(speed), '-p', String(pitch), '-z', '-w', 'word.wav', '--', text],
      print() {}, printErr() {},
      onAbort: () => reject(new Error('The speech engine stopped')),
      preRun: [() => {
        const root = '/usr/share/espeak-ng-data';
        for (const [name, bytes] of data) {
          const cut = name.lastIndexOf('/'), folder = cut < 0 ? root : `${root}/${name.slice(0, cut)}`;
          engine.FS.createPath('/', folder.slice(1), true, true);
          engine.FS.writeFile(`${root}/${name}`, bytes);
        }
      }],
      postRun: [() => {
        try { resolve(engine.FS.readFile('word.wav')); } catch { reject(new Error('The speech engine said nothing')); }
      }],
    };
    EspeakNg(engine);
  });
}

onmessage = async ({ data: { id, words, options } }) => {
  try {
    const ready = await load(), sounds = [];
    for (const word of words) sounds.push(await speak(ready, word, options));
    postMessage({ id, sounds }, sounds.map(sound => sound.buffer));
  } catch (error) {
    postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
