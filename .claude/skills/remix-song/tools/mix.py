# A mixed and mastered render of a built version: python -I mix.py <out without ending> [--lufs -14] [--voice -6] [--doubles 1]
# Needs the build made with STEMS=1 (each part as <out>-stem-<part>.wav) and <out>-voice.wav. The parts keep the
# balance the project gives them; each gets EQ and compression for what it is, the melodic ones a shared room and a
# small dip under the voice. The voice gets two doubles from its own take (a few cents apart, a few milliseconds late,
# panned left and right, louder where it is sung loudest), a plate, a dotted-eighth echo, and sits --voice dB under the
# music. The master is glued, lightly shaped, limited to --lufs integrated loudness with true peaks at -1 dB or under.
# Writes <out>-master.wav and prints what to judge it by. Not the app's own effects: a mixdown made outside it.
import glob, json, os, sys
import numpy as np, soundfile as sf
from scipy.signal import lfilter, resample_poly
from pedalboard import Pedalboard, HighpassFilter, LowpassFilter, PeakFilter, HighShelfFilter, LowShelfFilter, Compressor, Reverb, Limiter, time_stretch

O = sys.argv[1]; arg = lambda k, d: float(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else d
LUFS, VOICE, DOUBLES = arg('--lufs', -14), arg('--voice', -6), arg('--doubles', 1)
p = json.load(open(f'{O}.json'))['project']; tempo = p['tempo']; SR = 44100
base = os.path.basename(O); stems = {os.path.basename(f)[len(base) + 6:-4]: sf.read(f, dtype='float32')[0] for f in sorted(glob.glob(f'{glob.escape(O)}-stem-*.wav'))}
if not stems: sys.exit('no stems: build again with STEMS=1')
v = sf.read(f'{O}-voice.wav', dtype='float32')[0]; n = min(len(next(iter(stems.values()))), len(v)); stems = {k: x[:n] for k, x in stems.items()}; lead, echoes = v[:n, 0].copy(), v[:n, 1].copy()
fx = lambda chain, x: chain(np.ascontiguousarray(x.T if x.ndim > 1 else x[None], np.float32), SR).T if x.ndim > 1 else chain(np.ascontiguousarray(x[None], np.float32), SR)[0]
rms = lambda x: np.sqrt(np.mean(np.square(x)) + 1e-12); db = lambda x: 20 * np.log10(rms(x))

def loudness(x):
    # ITU-R BS.1770: K-weighted, 400 ms blocks, gated at -70 LUFS and 10 LU under the ungated level.
    def biquad(kind, fc, Q, G=0.):
        A, w = 10 ** (G / 40), 2 * np.pi * fc / SR; c, a = np.cos(w), np.sin(w) / (2 * Q)
        if kind == 'shelf': return [A * ((A + 1) + (A - 1) * c + 2 * np.sqrt(A) * a), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - 2 * np.sqrt(A) * a)], [(A + 1) - (A - 1) * c + 2 * np.sqrt(A) * a, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - 2 * np.sqrt(A) * a]
        return [(1 + c) / 2, -(1 + c), (1 + c) / 2], [1 + a, -2 * c, 1 - a]
    z = x
    for f in (biquad('shelf', 1500, 1 / np.sqrt(2), 4), biquad('hp', 38, .5)): z = lfilter(*f, z, axis=0)
    hop, size = int(.1 * SR), int(.4 * SR); e = np.array([np.mean(z[i:i + size] ** 2, axis=0).sum() for i in range(0, len(z) - size, hop)]) + 1e-12
    l = -.691 + 10 * np.log10(e); e = e[l > -70]; e = e[-.691 + 10 * np.log10(e) > -.691 + 10 * np.log10(e.mean()) - 10]; return -.691 + 10 * np.log10(e.mean())
peak = lambda x: np.abs(resample_poly(x, 4, 1, axis=0)).max()
envelope = lambda x, ms: np.sqrt(np.convolve(x ** 2, np.ones(int(SR * ms / 1000)) / int(SR * ms / 1000), 'same'))
pan = lambda x, where: np.stack([x * np.cos((where + 1) * np.pi / 4), x * np.sin((where + 1) * np.pi / 4)], 1)

# The voice: its doubles, its bus, its sends.
sung = envelope(lead, 50) > 10 ** (-48 / 20)
def double(x, cents, ms, depth, rate):
    y = time_stretch(x[None], SR, stretch_factor=1.0, pitch_shift_in_semitones=cents / 100, high_quality=True)[0][:len(x)]; y = np.pad(y, (0, len(x) - len(y)))
    k = np.arange(len(y)); return np.interp(k - (ms + depth * np.sin(2 * np.pi * rate * k / SR)) * SR / 1000, k, y, left=0).astype(np.float32)
hop = SR // 10; level = np.array([rms(lead[i:i + 4 * SR]) for i in range(0, n, hop)]); loud = np.percentile(level[level > 1e-3], 60) if (level > 1e-3).any() else 1
big = np.repeat(np.convolve((level >= loud).astype(float), np.ones(10) / 10, 'same'), hop)[:n]; big = np.pad(big, (0, n - len(big)))
dbus = np.zeros((n, 2), np.float32)
if DOUBLES:
    shape = Pedalboard([HighpassFilter(160), LowpassFilter(8000), Compressor(threshold_db=-22, ratio=4, attack_ms=3, release_ms=80)]); gain = 10 ** ((-13 + 5 * big) / 20)
    dbus = pan(fx(shape, double(lead, 7, 17, 2.5, .31)) * gain, -.75) + pan(fx(shape, double(lead, -8, 24, 3, .23)) * gain, .75)
vbus = fx(Pedalboard([Compressor(threshold_db=-20, ratio=2.5, attack_ms=8, release_ms=120)]), pan(lead, 0) + dbus)
beat = 60 / tempo; send = lead + .35 * dbus.mean(1) + echoes; pre = np.concatenate([np.zeros(int(.03 * SR), np.float32), send])[:n]
plate = fx(Pedalboard([Reverb(room_size=.62, damping=.55, wet_level=1, dry_level=0, width=1), HighpassFilter(280), LowpassFilter(7000)]), np.stack([pre, pre], 1))
def echo(x, seconds, feedback):
    D = int(seconds * SR); b = np.zeros(D + 1); b[D] = 1; a = np.zeros(D + 1); a[0] = 1; a[D] = -feedback; return lfilter(b, a, x).astype(np.float32)
taps = Pedalboard([HighpassFilter(450), LowpassFilter(4200)]); delay = np.stack([fx(taps, echo(lead * .6 + echoes * 2, beat * .75, .3)), fx(taps, echo(lead * .6 + echoes * 2, beat * 1.5, .25))], 1)
vwet = plate * 10 ** (-15 / 20) * rms(vbus[sung]) / (rms(plate[sung]) + 1e-9) + delay * 10 ** (-21 / 20) * rms(vbus[sung]) / (rms(delay[sung]) + 1e-9) if sung.any() else np.zeros((n, 2), np.float32)

# The band: each part for what it is, a shared room for the melodic ones, a dip under the voice for them.
duck = (10 ** (-2 * np.clip(envelope(lead, 120) / (np.percentile(envelope(lead, 120)[sung], 70) + 1e-9), 0, 1) / 20))[:, None] if sung.any() else np.ones((n, 1), np.float32)
band, room = np.zeros((n, 2), np.float32), np.zeros((n, 2), np.float32)
for name, x in stems.items():
    low = name.lower()
    if 'drum' in low:
        hard = fx(Pedalboard([Compressor(threshold_db=-30, ratio=6, attack_ms=4, release_ms=100)]), x); y = fx(Pedalboard([HighpassFilter(28)]), x) + .35 * hard * rms(x) / (rms(hard) + 1e-9); room += .12 * y
    elif 'bass' in low or 'sub' in low or '808' in low:
        y = fx(Pedalboard([HighpassFilter(32), Compressor(threshold_db=-24, ratio=4, attack_ms=15, release_ms=160), LowpassFilter(5500)]), x); y = np.repeat(y.mean(1, keepdims=True), 2, 1)
    elif 'robot' in low: y = x; room += .3 * y
    else:
        y = fx(Pedalboard([HighpassFilter(100), PeakFilter(350, -1.5, 1)]), x) * duck; room += .3 * y
    band += y
room = fx(Pedalboard([Reverb(room_size=.38, damping=.6, wet_level=1, dry_level=0, width=1), HighpassFilter(200), LowpassFilter(8000)]), room) * .35
music = band + room; both = sung & (np.abs(music).mean(1) > 1e-3)
k = 10 ** ((db(music[both].mean(1)) + VOICE - db(vbus[both].mean(1))) / 20) if both.any() else 1
mix = music + (vbus + vwet) * k

# The master: glue, a little shape, then up to the loudness with a limiter, and the true peak held at -1 dB.
k6 = lambda x: (lambda X, f: 10 * np.log10(X[f > 6000].sum() / X[f < 6000].sum()))(np.abs(np.fft.rfft(x[len(x) // 2 - SR * 30:len(x) // 2 + SR * 30].mean(1))) ** 2, np.fft.rfftfreq(SR * 60, 1 / SR))
# The top is set where the owner's ears agreed (about -22 dB above 6 kHz; -16 was harsh): a shelf at 5 kHz takes it to -21.
mix = fx(Pedalboard([HighShelfFilter(5000, float(np.clip(-21 - k6(mix), -6, 1)))]), mix)
mix = fx(Pedalboard([HighpassFilter(26), LowShelfFilter(90, .8), PeakFilter(320, -1, .8), Compressor(threshold_db=-18, ratio=1.8, attack_ms=30, release_ms=250)]), mix / (np.abs(mix).max() + 1e-9) * .5)
gain = 10 ** ((LUFS - loudness(mix)) / 20)
for _ in range(4):
    into = mix * gain; out = fx(Pedalboard([Limiter(threshold_db=-2, release_ms=120)]), into); out *= min(1, 10 ** (-1 / 20) / peak(out)); gain *= 10 ** ((LUFS - loudness(out)) / 20)
sf.write(f'{O}-master.wav', out, SR, subtype='PCM_24'); took = 20 * np.log10(np.abs(into).max() / np.abs(out).max())
print(f'loudness {loudness(out):.1f} LUFS (aim {LUFS:g}), true peak {20 * np.log10(peak(out)):.1f} dB, limiter took {took:.1f} dB off the loudest peak')
doubled = f"its doubles {db(dbus[sung].mean(1)) - db(lead[sung]):+.1f} dB, " if DOUBLES and sung.any() else ''
said = f'voice {db((vbus * k)[both].mean(1)) - db(music[both].mean(1)):+.1f} dB against the band (aim {VOICE:g})' if both.any() else 'no singing'
print(f'{said}, {doubled}above 6 kHz {k6(out):.1f} dB (about -22)')
