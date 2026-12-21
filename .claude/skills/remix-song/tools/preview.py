# The dry render and the voice, the voice through the app's own Hall and echo as the project sets them: python -I preview.py <out without ending>
# Prints what to judge a mix by. The instruments' own effects are not in it.
import json, sys, numpy as np, librosa, soundfile as sf
from scipy.signal import lfilter, fftconvolve
O = sys.argv[1]; p = json.load(open(f'{O}.json'))['project']; e = p['effectsLoop']; mix, SR = sf.read(f'{O}-dry.wav'); v, _ = sf.read(f'{O}-voice.wav'); n = len(mix); tracks = p.get('audioTracks', []); out = mix
db = lambda x: 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)
def hall(spread, decay, pre):
    N = int(SR * (decay + .3)); x = np.zeros(N); x[int(pre * SR)] = 1; y = np.zeros(N)
    for d in (1116, 1188, 1277, 1356, 1491, 1617):
        D = d + spread; a = np.zeros(D + 129); a[0] = 1; a[-1] = -10 ** (-3 * (D + 128) / SR / decay); b = np.zeros(D + 1); b[D] = 1; y += lfilter(b, a, x)
    for d in (556, 341, 225): D = d + spread; a = np.zeros(D + 129); a[0] = 1; a[-1] = -.5; w = lfilter([1], a, y); y = np.concatenate([np.zeros(D), w[:-D]]) - y
    return y * .02 * 10 ** (-.04 / decay)
if tracks:
    names = {'Vocal': 0, 'Vocal echoes': 1}; send = lambda k: sum(v[:, names[t['name']]] * t.get('sends', {}).get(k, 0) for t in tracks); back = e['returns']['synth']; dry = v.sum(1); r, d = e['reverb'], e['delay']
    BEATS = {'1/4': 1, '1/4d': 1.5, '1/4t': 2 / 3, '1/8': .5, '1/8d': .75, '1/8t': 1 / 3, '1/16': .25, '1/16d': .375, '1/2': 2}; D = int((60 / p['tempo'] * BEATS[d['sync']] if d.get('sync') in BEATS else d.get('time', .3)) * SR)
    b = np.zeros(D + 1); b[D] = 1; a = np.zeros(D + 1); a[0] = 1; a[D] = -d['feedback']; echo = lfilter(b, a, send('delay')) * d['mix'] * back * d['enabled']
    s = send('reverb') * r['mix'] * min(1, (2.1 / r['decay']) ** .5) * back * r['enabled']; wet = np.stack([fftconvolve(s, hall(k, r['decay'], r.get('preDelay', 0)))[:n] for k in (0, 23)], 1); out = mix + (dry + echo)[:, None] + wet; on = np.abs(dry) > .01
    print(f'voice against the music {db(dry[on]) - db(mix[on, 0]):+.1f} dB (about -7), its reverb {db(wet[:, 0]) - db(dry):+.1f} and echo {db(echo) - db(dry):+.1f} against it (about -14)')
k = SR * 60; y = out[max(0, n // 2 - k):n // 2 + k].mean(1); X = np.abs(librosa.stft(y, n_fft=2048)) ** 2; f = librosa.fft_frequencies(sr=SR, n_fft=2048); pk = np.abs(out).max()
print(f'loudest {pk:.2f} (0.5 to 0.7), above 6 kHz {10 * np.log10(X[f > 6000].sum() / X[f < 6000].sum()):.1f} dB (about -22; the owner heard -16 as harsh hats)'); sf.write(f'{O}-preview.wav', out * min(1, .9 / pk), SR, subtype='PCM_16')
