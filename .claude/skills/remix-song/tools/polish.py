# The singing cleaned for a regular version, in its own time: python -I polish.py <work folder> [--tune 0.8]
# Only where words were heard is kept (the band's bleed between lines is silenced), each held note is moved most of
# the way to the section's own scale, then EQ, a gate, a de-esser, two compressors and a slow rider that evens the
# lines out. Writes vocal-clean-32000.wav and vocal-clean-24000.wav, which build.mts carries in place of vocal-*.wav.
import json, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np, librosa, soundfile as sf
from scipy.signal import butter, sosfilt
from pedalboard import time_stretch, Pedalboard, HighpassFilter, PeakFilter, HighShelfFilter, Compressor, NoiseGate

W = sys.argv[1]; AMOUNT = float(sys.argv[sys.argv.index('--tune') + 1]) if '--tune' in sys.argv else .8
A = json.load(open(f'{W}/analysis.json')); sr = 44100; v = librosa.load(f'{W}/stems/vocals.wav', sr=sr)[0].astype(np.float32)
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']; cents = A['cents'] / 100; ADVANCE = -.06
scale = lambda t: next((s.get('scale', A['scale']) for s in A['sections'] if s['start'] <= t < s['end']), A['scale'])
allowed = lambda t: np.array([m for m in range(30, 90) if NAMES[m % 12] in scale(t)])

# Where the singing is: the words' times, joined across short breaths, with room for breaths and tails.
regions = []
for w in A['lyrics']:
    if regions and w['start'] - regions[-1][1] < 1.4: regions[-1][1] = w['end'] + .5
    else: regions.append([max(0, w['start'] - .45), w['end'] + .5])

def pitch(y):
    z = librosa.resample(y, orig_sr=sr, target_sr=22050); f, voiced, _ = librosa.pyin(z, fmin=75, fmax=900, sr=22050, frame_length=2048, hop_length=256)
    return np.where(voiced, 12 * np.log2(f / 440) + 69 - cents, np.nan)
def curve(y, t0):
    m = pitch(y); n = len(m); shift = np.zeros(n); i = 0; notes = []
    while i < n:
        if not np.isfinite(m[i]): i += 1; continue
        j = i
        while j + 1 < n and np.isfinite(m[j + 1]) and abs(m[j + 1] - np.nanmedian(m[max(i, j - 12):j + 1])) < .8: j += 1
        if j - i >= 7:
            c = np.nanmedian(m[i:j + 1]); NOTES = allowed(t0 + i * 256 / 22050); notes.append((i, j, np.clip(NOTES[np.argmin(abs(NOTES - c))] - c, -1, 1) * AMOUNT))
        i = j + 1
    for q, (i, j, d) in enumerate(notes): shift[i:(notes[q + 1][0] if q + 1 < len(notes) and notes[q + 1][0] - j < 20 else j + 1)] = d
    k = np.hanning(13); return np.interp(np.arange(len(y)) / sr + ADVANCE, np.arange(n) * 256 / 22050, np.convolve(shift, k / k.sum(), 'same') - cents)

def deess(y, over=6.0):
    # The band above 5.5 kHz held down where it rises more than `over` dB above its own usual level.
    hi = sosfilt(butter(4, 5500, 'hp', fs=sr, output='sos'), y); env = np.sqrt(np.convolve(hi ** 2, np.ones(220) / 220, 'same')) + 1e-7
    on = env[np.abs(y) > 1e-3]; thr = np.median(on) * 10 ** (over / 20) if len(on) else 1
    g = np.minimum(1, (thr / env) ** .7); g = np.convolve(g, np.hanning(89) / np.hanning(89).sum(), 'same'); return y - hi + hi * g

def ride(y, span=.35, most=6.0):
    # A slow hand on the fader: each line brought towards the same loudness, by at most `most` dB, never lifting silence.
    hop = int(.01 * sr); fr = np.sqrt(np.array([np.mean(y[i:i + hop] ** 2) for i in range(0, len(y), hop)]) + 1e-12); db = 20 * np.log10(fr)
    sung = db > -42; target = np.median(db[sung]) if sung.any() else -20; k = int(span / .01) | 1
    smooth = np.convolve(np.where(sung, db, np.nan_to_num(target)), np.ones(k) / k, 'same'); gain = np.where(sung, np.clip(target - smooth, -most, most), 0)
    gain = np.convolve(gain, np.hanning(21) / np.hanning(21).sum(), 'same'); return y * np.repeat(10 ** (gain / 20), hop)[:len(y)]

chain = Pedalboard([HighpassFilter(80), HighpassFilter(80), NoiseGate(threshold_db=-50, ratio=3, attack_ms=1, release_ms=150), PeakFilter(280, -2.5, .9), PeakFilter(3200, 2.0, .8),
                    Compressor(threshold_db=-24, ratio=3, attack_ms=5, release_ms=90), Compressor(threshold_db=-14, ratio=6, attack_ms=1, release_ms=50), HighShelfFilter(10000, 1.5)])
def make(r):
    a, z = r; a0 = max(0, a - .25); x = v[int(a0 * sr):int((z + .25) * sr)]
    y = time_stretch(x[None], sr, stretch_factor=np.ones(len(x)), pitch_shift_in_semitones=curve(x, a0).astype(np.float64), high_quality=True, preserve_formants=True)[0]
    y = np.pad(y, (0, max(0, len(x) - len(y))))[:len(x)]; y = deess(chain(y[None].astype(np.float32), sr)[0]); y = ride(y)
    w = np.zeros(len(y), np.float32); i0, i1 = int((a - a0) * sr), int((z - a0) * sr); w[i0:i1] = 1; f = int(.06 * sr)
    w[i0:i0 + f] = np.linspace(0, 1, len(w[i0:i0 + f])); w[max(i0, i1 - f):i1] = np.linspace(1, 0, len(w[max(i0, i1 - f):i1])); return a0, y * w

out = np.zeros_like(v)
with ThreadPoolExecutor(4) as pool:
    for a0, y in pool.map(make, regions): i = int(a0 * sr); out[i:i + len(y)] += y[:len(out) - i]
# As loud as the raw singing was, so a project's voice volume means what it did.
raw = np.concatenate([v[int(a * sr):int(z * sr)] for a, z in regions]); new = np.concatenate([out[int(a * sr):int(z * sr)] for a, z in regions])
out *= min(np.sqrt(np.mean(raw ** 2)) / (np.sqrt(np.mean(new ** 2)) + 1e-9), .95 / (np.abs(out).max() + 1e-9))
for rate in (32000, 24000): sf.write(f'{W}/vocal-clean-{rate}.wav', librosa.resample(out, orig_sr=sr, target_sr=rate), rate, subtype='PCM_16')
print(f'{len(regions)} stretches of singing, {sum(z - a for a, z in regions):.0f} s; tuned {AMOUNT:.0%} of the way to each section\'s scale; vocal-clean-32000.wav and -24000.wav')
