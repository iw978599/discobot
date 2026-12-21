# Cuts the singing into lines and words at a remix's tempo, gently tuned: python -I vocals.py <work folder> <bpm> [--tune 0.9]
# Lines come from the words' own times in analysis.json. Extra cuts: cuts.json in the work folder, {"hold": ["l07", 1, 1]}
# (from the second word of line 7 to the same word) or {"hold": [211.0, 211.66, 211.06]} (from, to and the moment that
# belongs on the beat, in seconds). Makes lib-<bpm>.wav, one recording of every cut, and lib-<bpm>.json.
import json, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np, librosa, soundfile as sf
from pedalboard import time_stretch, Pedalboard, HighpassFilter, Compressor, NoiseGate, HighShelfFilter

W, bpm = sys.argv[1], float(sys.argv[2]); AMOUNT = float(sys.argv[sys.argv.index('--tune') + 1]) if '--tune' in sys.argv else .9
A = json.load(open(f'{W}/analysis.json')); sr, OUT = 44100, 32000; v = librosa.load(f'{W}/stems/vocals.wav', sr=sr)[0]
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']; cents = A['cents'] / 100
allowed = lambda t: np.array([m for m in range(30, 90) if NAMES[m % 12] in next((s.get('scale', A['scale']) for s in A['sections'] if s['start'] <= t < s['end']), A['scale'])]); bars, beats = np.array(A['bars']), A['beats']
ADVANCE = -.06  # Rubber Band applies a moving pitch about 60 ms early; measured, not guessed
where = lambda t: float(np.interp(t, bars, np.arange(len(bars)))) * beats
lyric = A['lyrics']; lines, cuts = [], {}
for w in lyric:
    # A new line after a breath, or at a capital: that is how the words were heard as lines.
    fresh = w['word'][:1].isupper() and w['word'].split("'")[0] != 'I' and lines and len(lines[-1]) >= 3
    if lines and not fresh and w['start'] - lines[-1][-1]['end'] < .8: lines[-1].append(w)
    else: lines.append([w])
flat = [w for l in lines for w in l]
def room(first, last):
    # A little before the first word and after the last, but never into the neighbours: a line cut early loses its last word.
    i, k = flat.index(first), flat.index(last); before, after = flat[i - 1]['end'] if i else 0, flat[k + 1]['start'] if k + 1 < len(flat) else len(v) / sr
    return max(first['start'] - .12, min(first['start'] - .01, (before + first['start']) / 2)), min(last['end'] + .3, max(last['end'] + .02, after - .03))
for i, l in enumerate(lines): cuts[f'l{i + 1:02d}'] = (*room(l[0], l[-1]), l[0]['start'] + .03, ' '.join(w['word'] for w in l))
try: extra = json.load(open(f'{W}/cuts.json'))
except FileNotFoundError: extra = {}
for n, c in extra.items():
    if isinstance(c[0], str): l = lines[int(c[0][1:]) - 1][c[1]:c[2] + 1]; cuts[n] = (*room(l[0], l[-1]), l[0]['start'] + .03, ' '.join(w['word'] for w in l))
    else: cuts[n] = (c[0], c[1], c[2] if len(c) > 2 else c[0], '')

def pitch(y):
    z = librosa.resample(y, orig_sr=sr, target_sr=22050); f, voiced, _ = librosa.pyin(z, fmin=75, fmax=900, sr=22050, frame_length=2048, hop_length=256); return np.where(voiced, 12 * np.log2(f / 440) + 69 - cents, np.nan)
def curve(y, NOTES):
    # A note is moved as a whole and by most of the way only, eased in and out: its own slides and wobble stay as sung.
    m = pitch(y); n = len(m); shift = np.zeros(n); i = 0; notes = []
    while i < n:
        if not np.isfinite(m[i]): i += 1; continue
        j = i
        while j + 1 < n and np.isfinite(m[j + 1]) and abs(m[j + 1] - np.nanmedian(m[max(i, j - 12):j + 1])) < .8: j += 1
        if j - i >= 7: c = np.nanmedian(m[i:j + 1]); notes.append((i, j, np.clip(NOTES[np.argmin(abs(NOTES - c))] - c, -1, 1) * AMOUNT))
        i = j + 1
    for q, (i, j, d) in enumerate(notes): shift[i:(notes[q + 1][0] if q + 1 < len(notes) and notes[q + 1][0] - j < 20 else j + 1)] = d
    k = np.hanning(13); return np.interp(np.arange(len(y)) / sr + ADVANCE, np.arange(n) * 256 / 22050, np.convolve(shift, k / k.sum(), 'same') - cents)
def make(item):
    n, (a, z, mark, text) = item; a0 = max(0, a - .2); x = v[int(a0 * sr):int((z + .2) * sr)].astype(np.float32); t = np.arange(len(x)) / sr + a0
    i = np.clip(np.searchsorted(bars, t) - 1, 0, len(bars) - 2); rate = (bars[i + 1] - bars[i]) / beats / (60 / bpm)
    # Heard against half and double time as well: a slow song under a fast beat is not sung at twice the speed.
    fold = 2.0 ** round(np.log2(float(np.median(rate)))); rate = rate / fold; c = curve(x, allowed(mark))
    y = time_stretch(x[None], sr, stretch_factor=rate.astype(np.float64), pitch_shift_in_semitones=c.astype(np.float64), high_quality=True, preserve_formants=True)[0]
    y = y[int((a - a0) / rate[0] * sr):len(y) - int(.2 / rate[-1] * sr)]
    y = Pedalboard([HighpassFilter(110), NoiseGate(threshold_db=-46, ratio=2.5, attack_ms=2, release_ms=180), Compressor(threshold_db=-22, ratio=3, attack_ms=8, release_ms=120), HighShelfFilter(7500, gain_db=-2.5)])(y[None].astype(np.float32), sr)[0]
    k = min(len(y) // 3, int(.008 * sr)); y[:k] *= np.linspace(0, 1, k); k = min(len(y) // 3, int(.05 * sr)); y[-k:] *= np.linspace(1, 0, k)
    y = librosa.resample(y, orig_sr=sr, target_sr=OUT); loud = np.sqrt(np.mean(np.sort(y ** 2)[len(y) // 2:])) + 1e-9; y = y * min(.11 / loud, .85 / (np.abs(y).max() + 1e-9))
    b = where(mark); return n, y, dict(text=text, mark=round((mark - a) / float(rate[0]), 4), bar=int(b // beats), beat=round(b % beats, 3), fold=fold), float(np.median(rate))
gap = np.zeros(int(.25 * OUT), np.float32); lib, meta, at = [gap], {}, len(gap)
with ThreadPoolExecutor(4) as pool:
    for n, y, q, rate in pool.map(make, cuts.items()):
        meta[n] = dict(offset=at / OUT, length=len(y) / OUT, **q); lib += [y, gap]; at += len(y) + len(gap)
        print(f'{n:8s} {len(y) / OUT:5.2f}s speed {rate:.2f} from bar {q["bar"] + 1} beat {q["beat"] + 1:.2f}  {q["text"]}' + ('   (stretched a lot: may sound rough)' if not .8 < rate < 1.25 else ''), flush=True)
y = np.concatenate(lib); sf.write(f'{W}/lib-{bpm:g}.wav', y, OUT, subtype='PCM_16'); json.dump(meta, open(f'{W}/lib-{bpm:g}.json', 'w')); print(f'library {len(y) / OUT:.0f} s, {len(y) * 2 / 1048576:.1f} MB of the 12 a project file may carry')
