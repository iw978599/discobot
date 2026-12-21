// Words for the vocoder, spoken by the app's own engine: node speak.cjs <ui/public/speech> <work folder> <name> "the words"
const fs = require('fs'), [, , pub, out, name, text] = process.argv;
const box = { exports: {} };
new Function('module', 'exports', 'require', '__dirname', '__filename', `${fs.readFileSync(`${pub}/espeak-ng.js`, 'utf8')}\n;if (typeof module.exports !== 'function') module.exports = EspeakNg;`)(box, box.exports, require, pub, `${pub}/espeak-ng.js`);
const bundle = fs.readFileSync(`${pub}/english.bin`), line = bundle.indexOf(10); let at = line + 1;
const data = JSON.parse(bundle.subarray(0, line).toString()).map(([file, length]) => [file, bundle.subarray(at, at += length)]);
const speak = word => new Promise((resolve, reject) => {
  const engine = { wasmBinary: fs.readFileSync(`${pub}/espeak-ng.wasm`), arguments: ['-v', 'en-us', '-s', '165', '-p', '50', '-z', '-w', 'word.wav', '--', word], print() {}, printErr() {}, onAbort: reject,
    preRun: [() => { const root = '/usr/share/espeak-ng-data'; for (const [file, bytes] of data) { const cut = file.lastIndexOf('/'); engine.FS.createPath('/', (cut < 0 ? root : `${root}/${file.slice(0, cut)}`).slice(1), true, true); engine.FS.writeFile(`${root}/${file}`, bytes); } }],
    postRun: [() => resolve(engine.FS.readFile('word.wav'))] };
  box.exports(engine);
});
(async () => {
  const words = []; for (const word of text.split(/\s+/)) words.push(Buffer.from(await speak(word)).toString('base64'));
  fs.writeFileSync(`${out}/robot-${name}.json`, JSON.stringify({ text, words })); console.log(name, words.length, 'words'); process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
