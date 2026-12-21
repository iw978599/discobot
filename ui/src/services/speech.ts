import { encodeWav } from './wavExport';

// Typed words made into a recording of speech, for the vocoder (engine/src/synth/vocoder.ts). The voice is eSpeak
// NG, run off the page by public/speech/worker.js, which is fetched with its English the first time anyone speaks
// (about 820 KB) and kept by the service worker for use offline. What it makes is an ordinary sample.

export type SpeechVoice = 'us' | 'gb';
export interface SpeechOptions { voice: SpeechVoice; speed: number }
export const SPEECH_SPEED = { min: 80, max: 260, usual: 150 };
export const MAX_SPEECH_TEXT = 160;
// A lane's sample is cut at ten seconds (`MAX_DRUM_SAMPLE_SECONDS`), so speech stops at the last whole word before.
export const MAX_SPEECH_SECONDS = 10;
// Between two words: longer than any stop inside one, so the vocoder can tell where each word is (`WORD_GAP` there).
const GAP_SECONDS = 0.1;
const QUIET = 0.002, PEAK = 0.9;

// The words of a text: letters, digits and what belongs inside a word. Anything else only parts them.
export const wordsOf = (text: string): string[] => text.slice(0, MAX_SPEECH_TEXT).replace(/’/g, '\'').split(/[^\p{L}\p{N}'%&+-]+/u)
  .map(word => word.replace(/^['-]+|['-]+$/g, '')).filter(Boolean);

// A 16-bit WAV of one channel, as the engine writes it; its own header does not always say how long it is.
export function readSpeechWav(bytes: Uint8Array): { data: Float32Array; rate: number } | null {
  if (bytes.length < 46) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), rate = view.getUint32(24, true);
  if (view.getUint32(0, false) !== 0x52494646 || view.getUint16(34, true) !== 16 || rate < 8000 || rate > 48000) return null;
  const data = new Float32Array((bytes.length - 44) >> 1);
  for (let i = 0; i < data.length; i++) data[i] = view.getInt16(44 + i * 2, true) / 0x8000;
  return { data, rate };
}

// The words one after another, each with the silence round it taken off, a gap between each two and the whole at one
// level. `said` is how many fitted.
export function joinWords(words: Array<{ data: Float32Array; rate: number }>): { data: Float32Array; rate: number; said: number } | null {
  const rate = words[0]?.rate, gap = Math.round((rate ?? 0) * GAP_SECONDS), parts: Float32Array[] = [];
  let length = 0, said = 0;
  for (const word of words) {
    let from = 0, to = word.data.length;
    while (from < to && Math.abs(word.data[from]) < QUIET) from++;
    while (to > from && Math.abs(word.data[to - 1]) < QUIET) to--;
    const more = to - from + (parts.length ? gap : 0);
    if (length + more > rate * MAX_SPEECH_SECONDS) break;
    said++;
    if (to === from) continue;
    parts.push(word.data.subarray(from, to));
    length += more;
  }
  if (!parts.length) return null;
  const data = new Float32Array(length);
  let at = 0, peak = 0;
  for (const part of parts) { data.set(part, at); at += part.length + gap; }
  for (const value of data) peak = Math.max(peak, Math.abs(value));
  for (let i = 0; i < data.length; i++) data[i] *= PEAK / peak;
  return { data, rate, said };
}

let worker: Worker | null = null;
let asked = 0;
function ask(words: string[], options: SpeechOptions): Promise<Uint8Array[]> {
  const speaker = worker ??= new Worker(`${import.meta.env.BASE_URL}speech/worker.js`), id = ++asked;
  return new Promise((resolve, reject) => {
    const done = () => { speaker.removeEventListener('message', heard); speaker.removeEventListener('error', failed); };
    // A worker that could not start is let go, so the next try begins afresh.
    const failed = () => { done(); speaker.terminate(); if (worker === speaker) worker = null; reject(new Error('The voice could not be fetched. It needs a connection the first time it is used.')); };
    const heard = ({ data }: MessageEvent<{ id: number; sounds?: Uint8Array[]; error?: string }>) => {
      if (data.id !== id) return;
      if (data.sounds) { done(); resolve(data.sounds); } else failed();
    };
    speaker.addEventListener('message', heard);
    speaker.addEventListener('error', failed);
    speaker.postMessage({ id, words, options: { voice: options.voice === 'gb' ? 'en-gb' : 'en-us', speed: Math.round(Math.min(SPEECH_SPEED.max, Math.max(SPEECH_SPEED.min, options.speed))), pitch: 40 } });
  });
}

// The words spoken, as a WAV file named for them, and how many were left out for want of room.
export async function speakWords(text: string, options: SpeechOptions): Promise<{ file: File; left: number }> {
  const words = wordsOf(text);
  if (!words.length) throw new Error('Type some words first.');
  const sounds = (await ask(words, options)).map(readSpeechWav);
  const joined = joinWords(sounds.filter((sound): sound is NonNullable<typeof sound> => sound !== null));
  if (!joined) throw new Error('Nothing in those words can be spoken. Try English words.');
  const name = words.slice(0, joined.said).join(' ');
  return { file: new File([encodeWav([joined.data], joined.rate)], `${name.length > 48 ? `${name.slice(0, 47)}…` : name}.wav`, { type: 'audio/wav' }), left: words.length - joined.said };
}
