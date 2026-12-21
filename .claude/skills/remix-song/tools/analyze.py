# Works out a recording by itself: python -I analyze.py <recording> <work folder> [--redo stage,...]
# Stages, each kept in the work folder so a second run is quick: split, beats, notes, words, music.
# Writes analysis.json (everything) and report.md (what to read first, its doubts at the top).
import json, os, sys, time
from pathlib import Path
import numpy as np, librosa, soundfile as sf, torch

SRC, W = sys.argv[1], Path(sys.argv[2])
REDO = set(sys.argv[sys.argv.index('--redo') + 1].split(',')) if '--redo' in sys.argv else set()
W.mkdir(parents=True, exist_ok=True)
(W / 'stems').mkdir(exist_ok=True)
DEV = 'cuda' if torch.cuda.is_available() else 'cpu'
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
HARMONY = ['bass', 'guitar', 'piano', 'other']
doubts = []
name = lambda p: f'{NAMES[int(p) % 12]}{int(p) // 12 - 1}'
stem = lambda n, sr=22050: librosa.load(W / 'stems' / f'{n}.wav', sr=sr)[0]


def stage(key, file, make):
    path = W / file
    if path.exists() and key not in REDO:
        return path
    t = time.time(); make(path); print(f'{key}: {time.time() - t:.0f} s', flush=True)
    return path


def split(done):
    from demucs.pretrained import get_model
    from demucs.apply import apply_model
    y, sr = librosa.load(SRC, sr=44100, mono=False)
    if y.ndim == 1: y = np.stack([y, y])
    sf.write(W / 'stems' / 'mix.wav', y.T, sr)
    x = torch.tensor(y).float(); r = x.mean(0); x = (x - r.mean()) / r.std()
    # The six-part model for the instruments; the fine-tuned one, four times over, for a cleaner voice and drums.
    for model, shifts, wanted in (('htdemucs_6s', 1, ['bass', 'guitar', 'piano', 'other']), ('htdemucs_ft', 3, ['vocals', 'drums'])):
        m = get_model(model).eval()
        with torch.no_grad(): s = apply_model(m, x[None], device=DEV, shifts=shifts, split=True, overlap=.25)[0]
        for n in wanted: sf.write(W / 'stems' / f'{n}.wav', (s[m.sources.index(n)] * r.std() + r.mean()).cpu().numpy().T, sr)
        del m, s; torch.cuda.empty_cache()
    done.write_text('done')


def beats(path):
    # The beat from every part's attacks; the 1 where the chords change and the low end lands, and not where the snare does.
    sr, hop = 22050, 256; d, bass = stem('drums'), stem('bass'); har = sum(stem(p) for p in HARMONY); full = np.sqrt(np.mean(stem('mix') ** 2)); onset = lambda y: librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
    norm = lambda y: onset(y) / (np.percentile(onset(y), 98) + 1e-9) * min(1, np.sqrt(np.mean(y ** 2)) / full * 3); env = norm(d) + .5 * norm(bass) + .6 * norm(har)
    ac = librosa.autocorrelate(env - env.mean(), max_size=int(3 * sr / hop)); ac = ac / ac[0]; rate = sr / hop; found = []
    for start in range(60, 181, 4):
        t = 60 * rate / start; pulse = sum(ac[int(round(t * k))] / k ** .5 for k in (1, 2, 3, 4) if int(round(t * k)) < len(ac)); found.append((pulse * np.exp(-.5 * (np.log2(start / 108) / .6) ** 2), start))
    tries = []
    for _, start in sorted(found, reverse=True)[:4]:
        b = librosa.beat.beat_track(onset_envelope=env, sr=sr, hop_length=hop, start_bpm=start, tightness=100, trim=False)[1]; gap = np.diff(b); bpm = 60 * rate / np.median(gap)
        tries.append((np.mean([env[max(0, x - 2):x + 3].max() for x in b]) * np.exp(-.5 * (np.log2(bpm / 108) / .7) ** 2) - 2 * np.mean(abs(np.diff(gap)) / np.median(gap)), b, bpm))
    tries.sort(key=lambda x: -x[0]); b, main = tries[0][1], tries[0][2]; print('beat candidates', [(round(float(s), 2), round(float(x), 1)) for s, _, x in tries])
    # A song may change gear: the pulse is asked again every four seconds, and a stretch of twenty or more at another
    # tempo (not half, double or a drift) is tracked on its own.
    speeds = np.geomspace(60, 200, 90); size, jump = int(12 * rate), int(4 * rate); seen = []
    for a in range(0, max(1, len(env) - size), jump):
        w = env[a:a + size] - env[a:a + size].mean(); q = librosa.autocorrelate(w, max_size=int(4.2 * rate)); q = q / (q[0] + 1e-9)
        pull = lambda lag: q[max(1, int(lag) - 1):int(lag) + 3].max() if lag + 3 < len(q) else 0
        seen.append([sum(pull(60 * rate / s * k) for k in (1, 2, 3, 4)) / 4 - .12 * abs(np.log2(s / main)) for s in speeds])
    seen = np.array(seen); far = np.abs(np.log2(speeds[:, None] / speeds[None])); V = seen[0].copy(); back = []
    for row in seen[1:]: m = V[None] - np.minimum(6 * far, .9); back.append(m.argmax(1)); V = m.max(1) + row
    k = int(V.argmax()); way = [k]
    for m in back[::-1]: k = int(m[k]); way.append(k)
    pace = speeds[np.array(way[::-1])]; zones = [[0, [pace[0]]]]
    for i, s in enumerate(pace[1:], 1):
        ratio = abs(np.log2(s / np.median(zones[-1][1])))
        if ratio > .13 and abs(ratio - 1) > .13: zones.append([i, [s]])
        else: zones[-1][1].append(s)
    zones = [x for x in zones if len(x[1]) >= 5] or zones[:1]; merged = [zones[0]]
    for x in zones[1:]:
        if abs(np.log2(np.median(x[1]) / np.median(merged[-1][1]))) > .13: merged.append(x)
    if len(merged) > 1:
        track = lambda s: librosa.beat.beat_track(onset_envelope=env, sr=sr, hop_length=hop, bpm=float(s), tightness=200, trim=False)[1]; tracks = [track(np.median(x[1])) for x in merged]; hit = lambda x: env[max(0, x - 2):x + 3].max(); b = tracks[0]
        for x, new in zip(merged[1:], tracks[1:]):
            # The change is where leaving the old pulse for the new one catches the most attacks for each beat.
            guess = x[0] * jump + size // 2; near = range(guess - int(10 * rate), guess + int(10 * rate), 8); lo, hi = guess - int(14 * rate), guess + int(14 * rate)
            worth = lambda c: np.mean([hit(y) for y in b if lo < y < c] + [hit(y) for y in new if c <= y < hi]); c = max(near, key=worth); print(f'the tempo changes near {c / rate:.1f} s, to {np.median(x[1]):.0f}')
            b = np.concatenate([b[b < c], new[new >= c]]); b = b[np.concatenate([[True], np.diff(b) > .15 * rate])]
    C = librosa.feature.chroma_cqt(y=har, sr=sr, hop_length=hop, bins_per_octave=36); n = len(b); edge = np.append(b, min(C.shape[1], b[-1] + int(np.median(np.diff(b)))))
    c = np.array([np.median(C[:, a:max(a + 1, z)], 1) for a, z in zip(edge, edge[1:])]); u = lambda v: v / (np.linalg.norm(v) + 1e-9)
    turn = np.array([1 - u(c[max(0, i - 2):i].sum(0)) @ u(c[i:i + 2].sum(0)) if i else 0 for i in range(n)])
    X = np.abs(librosa.stft(d, n_fft=1024, hop_length=hop)) ** 2; f = librosa.fft_frequencies(sr=sr, n_fft=1024); at = lambda lo, hi: np.array([X[(f >= lo) & (f < hi)][:, max(0, x - 3):x + 6].sum(0).max() for x in b]) ** .25
    z = lambda v: np.clip((v - v.mean()) / (v.std() + 1e-9), -2, 3); bo = onset(bass); one = z(turn) + .5 * z(at(30, 110)) + .5 * z(np.array([bo[max(0, x - 3):x + 4].max() for x in b])) - .6 * z(at(1500, 5000)); best = None
    for m, prior in ((4, 1.0), (3, .8), (5, .6), (7, .6)):
        # The place in the bar of every beat, let slip now and then where the evidence is strong.
        gain = np.zeros((n, m)); gain[:, 0] = one; gain -= one.mean() / m; S = np.zeros((n, m)); F = np.zeros((n, m), int); S[0] = gain[0]
        for i in range(1, n):
            for k in range(m): j = (k - 1) % m; o = int(S[i - 1].argmax()); F[i, k], v = (j, S[i - 1, j]) if S[i - 1, j] >= S[i - 1, o] - 9 else (o, S[i - 1, o] - 9); S[i, k] = v + gain[i, k]
        k = int(S[-1].argmax()); places = [k]
        for i in range(n - 1, 0, -1): k = int(F[i, k]); places.append(k)
        places = np.array(places[::-1]); on = places == 0; worth = (one[on].mean() - one[~on].mean()) * np.sqrt(on.sum()) / np.sqrt(n / 4) * prior; print(f'bars of {m}: {worth:.2f}')
        if best is None or worth > best[0]: best = (worth, m, on)
    t = librosa.frames_to_time(b, sr=sr, hop_length=hop); np.savez(path, beats=t, downbeats=t[best[2]])


def notes(path):
    import pathlib, basic_pitch
    from basic_pitch.inference import predict, Model
    m = Model(pathlib.Path(basic_pitch.__file__).parent / 'saved_models/icassp_2022/nmp.onnx'); out = {}
    for n, lo, hi in (('bass', 35, 260), ('guitar', 75, 1400), ('piano', 60, 2000), ('other', 75, 2000), ('vocals', 75, 1000)):
        ev = predict(str(W / 'stems' / f'{n}.wav'), m, onset_threshold=.5, frame_threshold=.3, minimum_note_length=90, minimum_frequency=lo, maximum_frequency=hi)[2]
        out[n] = np.array(sorted([e[0], e[1], e[2], e[3]] for e in ev)).reshape(-1, 4)
    np.savez(path, **out)


def words(path):
    import whisper, torchaudio, torchaudio.functional as F
    a = stem('vocals', 16000); level = np.abs(a).max()
    if level < .01: path.write_text('[]'); return
    a = (a / level * .9).astype(np.float32)
    w = whisper.load_model('large-v3', device=DEV, download_root=str(W.parent / 'models' / 'whisper'))
    R = w.transcribe(a, word_timestamps=True, condition_on_previous_text=False, temperature=0, beam_size=5)
    del w; torch.cuda.empty_cache()
    rms = librosa.feature.rms(y=a, frame_length=1024, hop_length=160)[0]; heard = max(.25 * np.percentile(rms, 90), .01)
    # Whisper's times can be half a second out, so every word is placed again by forced alignment.
    B = torchaudio.pipelines.WAV2VEC2_ASR_LARGE_960H; M = B.get_model().to(DEV).eval(); ix = {c: i for i, c in enumerate(B.get_labels())}
    found = [x for g in R['segments'] for x in g.get('words', []) if g['avg_logprob'] > -1.1 and g['no_speech_prob'] < .95]
    groups, now = [], []
    for x in found:
        if now and (x['start'] - now[-1]['end'] > .7 or len(now) >= 14): groups.append(now); now = []
        now.append(x)
    if now: groups.append(now)
    out = []
    for i, g in enumerate(groups):
        lo = max(0, g[0]['start'] - .6, out[-1]['end'] if out else 0); hi = min(len(a) / 16000, g[-1]['end'] + .8, groups[i + 1][0]['end'] if i + 1 < len(groups) else 1e9)
        said = [(x, ''.join(c for c in x['word'].upper().replace('’', "'") if c in ix and c not in '-|')) for x in g]; said = [s for s in said if s[1].strip("'")]
        if not said or hi - lo < .2: continue
        y = a[int(lo * 16000):int(hi * 16000)]; x = torch.tensor((y - y.mean()) / (y.std() + 1e-9))[None].to(DEV)
        with torch.no_grad(): e = torch.log_softmax(M(x)[0], -1).cpu()
        tok = [ix[c] for c in '|'.join(s[1] for s in said)]
        if len(tok) * 2 >= e.shape[1]: continue
        al, sc = F.forced_align(e, torch.tensor([tok]), blank=0); sp = F.merge_tokens(al[0], sc[0].exp()); step = len(y) / 16000 / e.shape[1]; k = 0
        for x, letters in said:
            q = sp[k:k + len(letters)]; k += len(letters) + 1; s, z = lo + q[0].start * step, lo + q[-1].end * step
            loud = rms[int(s * 100):int(z * 100) + 2]
            if len(loud) and loud.max() < heard * .5: continue  # words heard in silence
            out.append(dict(word=x['word'].strip(), start=round(s, 3), end=round(z, 3), fit=round(float(np.mean([t.score for t in q])), 2), sure=round(float(x['probability']), 2), group=i))
    path.write_text(json.dumps(dict(language=R['language'], words=out)))


def music(path):
    Z = np.load(W / 'beats.npz'); bt, db = Z['beats'], Z['downbeats']; mix = stem('mix'); total = len(mix) / 22050
    nearest = [int(np.argmin(abs(bt - d))) for d in db]; gaps = np.diff(nearest); meter = int(np.bincount(gaps[(gaps > 1) & (gaps < 13)]).argmax())
    odd = [(i, int(g)) for i, g in enumerate(gaps) if g != meter]
    # Bars from the downbeats; a gap of several bars is filled in, a stray downbeat inside a bar is dropped.
    ones = [nearest[0]]
    for n in nearest[1:]:
        while n - ones[-1] >= 2 * meter: ones.append(ones[-1] + meter)
        if n - ones[-1] >= max(2, meter - 1): ones.append(n)
    while ones[0] - meter >= 0: ones.insert(0, ones[0] - meter)
    step = np.median(np.diff(bt)); lines = [float(bt[i]) for i in ones]
    while lines[0] - meter * step > -.15 * step: lines.insert(0, lines[0] - meter * step)
    while lines[-1] + meter * step < total: lines.append(lines[-1] + meter * step)
    bars = np.array(lines); n = len(bars) - 1; bpm = 60 * meter / np.diff(bars)
    steady = [float(np.median(bpm[max(0, i - 4):i + 5])) for i in range(n)]; turns = [i for i in range(6, n - 6) if abs(np.log2(np.median(bpm[i:i + 6]) / np.median(bpm[i - 6:i]))) > .2]
    if turns: doubts.append('THE TEMPO CHANGES GEAR near ' + ', '.join(f'{bars[i]:.0f}s ({steady[max(0, i - 6)]:.0f} to {steady[min(n - 1, i + 6)]:.0f})' for i in turns if i - 1 not in turns) + ': the bar lines just there are the least certain')
    if len(odd) > .06 * len(gaps): doubts.append(f'{len(odd)} of {len(gaps)} bars do not have {meter} beats: the time signature changes or the bar lines slip. Near: ' + ', '.join(f'{db[i]:.1f}s ({g})' for i, g in odd[:10]))
    spread = np.percentile(bpm, [10, 50, 90])
    if spread[2] / spread[0] > 1.03: doubts.append(f'the tempo moves ({spread[0]:.1f} to {spread[2]:.1f}): give each section its own tempo and cut the singing every two bars')
    if spread[1] > 150 or spread[1] < 75: doubts.append(f'{spread[1]:.0f} BPM could be counted as {spread[1] / 2 if spread[1] > 150 else spread[1] * 2:.0f}')
    where = lambda t: np.interp(t, bars, np.arange(len(bars)), left=-1, right=n + 1)  # in bars

    # How the beat divides: in two (straight or swung) or in three.
    dr = stem('drums', 44100); hop = 128; X = np.abs(librosa.stft(dr, n_fft=1024, hop_length=hop)) ** 2; fr = librosa.fft_frequencies(sr=44100, n_fft=1024)
    on = librosa.onset.onset_strength(y=dr, sr=44100, hop_length=hop, n_fft=1024); silent = np.sqrt(np.mean(dr ** 2)) < .003
    pk = np.array([], int) if silent else librosa.util.peak_pick(on, pre_max=12, post_max=12, pre_avg=60, post_avg=60, delta=.1 * np.percentile(on, 99), wait=18)
    ht = pk * hop / 44100; hb = where(ht); inside = (hb * meter) % 1
    third, half = np.mean((abs(inside - 1 / 3) < .06) | (abs(inside - 2 / 3) < .045)) if len(pk) else 0, np.mean((abs(inside - .5) < .06) | (abs(inside - .25) < .05) | (abs(inside - .75) < .05)) if len(pk) else 1
    triple = bool(third > half); per = 3 if triple else 4; steps = meter * per
    signature = {(4, 4): '4/4', (3, 4): '3/4', (5, 4): '5/4', (6, 4): '6/4', (7, 4): '7/4', (2, 3): '6/8', (4, 3): '12/8', (3, 3): '9/8', (2, 4): '2/4'}.get((meter, per), f'{meter} beats of {per}')
    back = inside[(inside > .44) & (inside < .72)]; swing = float(np.median(back)) if len(back) > 8 and not triple else .5
    if .56 < swing < .72: doubts.append(f'swung: the off-beat falls at {swing:.2f} of the beat (straight is 0.50, a full shuffle 0.67)')

    # Drums: how much each band jumps at each hit, on the grid of steps.
    band = lambda lo, hi: X[(fr >= lo) & (fr < hi)].sum(0); hits = {}
    for d, (lo, hi) in dict(kick=(30, 110), snare=(180, 700), crack=(1500, 5000), hat=(8000, 16000)).items():
        e = band(lo, hi); v = np.array([max(0, e[p:p + 14].max() - e[max(0, p - 14):max(1, p - 3)].mean()) for p in pk]); hits[d] = v / (np.percentile(v, 95) + 1e-12) if len(v) else v
    q = np.round(hb * steps).astype(int); drums = {d: np.zeros((n, steps)) for d in ('kick', 'snare', 'hat')}
    for i, k in enumerate(q):
        if not 0 <= k < n * steps: continue
        b, s = divmod(int(k), steps); K, S, H = hits['kick'][i], np.sqrt(hits['snare'][i] * hits['crack'][i]), hits['hat'][i]
        if K > .22 and K > .6 * S: drums['kick'][b, s] = max(drums['kick'][b, s], min(1, K))
        if S > .25: drums['snare'][b, s] = max(drums['snare'][b, s], min(1, S))
        if H > .1: drums['hat'][b, s] = max(drums['hat'][b, s], min(1, H))

    # Harmony: colour of each beat, the tuning, the key, a chord for each beat.
    N = np.load(W / 'notes.npz'); parts = {p: stem(p) for p in HARMONY}; har = sum(parts.values()); tune = float(librosa.estimate_tuning(y=har, sr=22050))
    if abs(tune) > .1: doubts.append(f'the recording is {tune * 100:+.0f} cents from standard pitch: vocal-32000.wav is moved as a whole to match the instruments, and vocals.py does the same')
    C = librosa.feature.chroma_cqt(y=har, sr=22050, hop_length=512, tuning=tune, bins_per_octave=36); CB = librosa.feature.chroma_cqt(y=parts['bass'], sr=22050, hop_length=512, fmin=librosa.note_to_hz('E1'), n_octaves=3, tuning=tune)
    grid = np.interp(np.arange(n * meter + 1) / meter, np.arange(n + 1), bars); at = np.clip((grid * 22050 / 512).astype(int), 0, C.shape[1] - 1)
    cut = lambda M: np.array([np.median(M[:, a:max(a + 1, z)], 1) for a, z in zip(at, at[1:])]); cb, bb = cut(C), cut(CB)
    unit = lambda M: M / (np.linalg.norm(M, axis=-1, keepdims=True) + 1e-9); cb, bb = unit(cb), unit(bb)
    KINDS = {'': [0, 4, 7], 'm': [0, 3, 7], '7': [0, 4, 7, 10], 'maj7': [0, 4, 7, 11], 'm7': [0, 3, 7, 10], 'sus4': [0, 5, 7], '5': [0, 7]}; COST = {'': 0, 'm': 0, '7': .05, 'maj7': .09, 'm7': .07, 'sus4': .08, '5': .07}
    chords = [(r, k) for r in range(12) for k in KINDS]; T = np.zeros((len(chords), 12))
    for i, (r, k) in enumerate(chords): T[i, [(r + s) % 12 for s in KINDS[k]]] = 1
    weigh = np.bincount(N['bass'][:, 2].astype(int) % 12, N['bass'][:, 1] - N['bass'][:, 0], 12) if len(N['bass']) else np.zeros(12)
    mean = cb.mean(0) + .5 * weigh / (weigh.max() + 1e-9); MAJ, MIN = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]), np.array([6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
    fit = sorted(((float(np.corrcoef(np.roll(p, r), mean)[0, 1]), r, m) for r in range(12) for p, m in ((MAJ, 'major'), (MIN, 'minor'))), reverse=True)
    score = cb @ unit(T).T - np.array([COST[k] for _, k in chords]) + .3 * np.array([[b[r] for r, _ in chords] for b in bb])
    L = np.zeros_like(score); P = np.zeros(score.shape, int); L[0] = score[0]
    for i in range(1, len(score)):
        turn = .12 if i % meter == 0 else .22 if meter == 4 and i % 2 == 0 else .4; best = int(L[i - 1].argmax()); stay = L[i - 1]; move = L[i - 1][best] - turn
        P[i] = np.where(stay >= move, np.arange(len(chords)), best); L[i] = np.maximum(stay, move) + score[i]
    seq = [int(L[-1].argmax())]
    for i in range(len(score) - 1, 0, -1): seq.append(int(P[i][seq[-1]]))
    seq = seq[::-1]; chord = lambda i: NAMES[chords[i][0]] + chords[i][1]
    # The key: the profile's best few, settled by which one's own chords the song spends its time on, and where it rests.
    count = {}; quiet = np.array([np.sqrt(np.mean(har[int(a * 22050):int(z * 22050)] ** 2)) if z > a and int(z * 22050) > 0 else 0 for a, z in zip(np.maximum(grid, 0), np.maximum(grid[1:], .01))]); sounding = quiet > .1 * np.percentile(quiet, 90)
    for i, s in enumerate(seq):
        if sounding[i]: count[s] = count.get(s, 0) + 1
    # How long the band spends on each of the twelve notes, in the whole song or some of its bars.
    def spent(a=0, z=n):
        c = np.zeros(12)
        for p in HARMONY:
            for o, e, pitch, v in N[p]:
                if bars[a] <= o < bars[z] and v > .35: c[int(pitch) % 12] += e - o
        return c / (c.sum() + 1e-9)
    whole = spent()
    def home(r, mode):
        own = {(r + s) % 12 for s in ((0, 2, 4, 5, 7, 9, 11) if mode == 'major' else (0, 2, 3, 5, 7, 8, 10, 11))}; all_ = sum(count.values()) + 1e-9
        inside_ = sum(c for s, c in count.items() if all((chords[s][0] + x) % 12 in own for x in KINDS[chords[s][1]])) / all_
        tonic = sum(c for s, c in count.items() if chords[s][0] == r and (('m' in chords[s][1] and chords[s][1] != 'maj7') == (mode == 'minor') or chords[s][1] in ('5', 'sus4'))) / all_
        return inside_ + .8 * tonic + 4 * sum(whole[s] for s in own if mode == 'major' or s != (r + 11) % 12)
    keys = sorted(((f + home(r, m), r, m) for f, r, m in fit[:6]), reverse=True); key = (keys[0][1], keys[0][2]); scale = [(key[0] + s) % 12 for s in ((0, 2, 4, 5, 7, 9, 11) if key[1] == 'major' else (0, 2, 3, 5, 7, 8, 10))]
    if keys[0][0] - keys[1][0] < .12: doubts.append(f'the key could be {NAMES[keys[1][1]]} {keys[1][2]} (close to {NAMES[key[0]]} {key[1]})')

    # A bare fifth is named for the chord the key makes of it.
    third_ = lambda c: next((i for i, (r, k) in enumerate(chords) if r == chords[c][0] and k == ('' if (chords[c][0] + 4) % 12 in scale else 'm')), c) if chords[c][1] == '5' and chords[c][0] in scale else c
    seq = [third_(c) for c in seq]
    # The notes of one section: the key's, but where the band plainly plays the neighbour of one instead (a borrowed
    # chord, a mode), that. Tuning a voice to the key alone bent every such note a semitone out.
    def local(a, z):
        c, own = spent(a, z), list(scale)
        for i, s in enumerate(scale):
            for o in ((s + 1) % 12, (s - 1) % 12):
                if o not in scale and c[o] > .04 and c[o] > 3 * c[s]: own[i] = o
        return own
    # Bar by bar, then the sections: where the sound or the chords change, in phrases of four bars where they fit.
    level = lambda y, sr=22050: np.array([np.sqrt(np.mean(y[max(0, int(a * sr)):max(1, int(z * sr))] ** 2)) for a, z in zip(bars, bars[1:])]); loud = {p: level(parts[p]) for p in HARMONY}; loud['drums'], loud['vocals'] = level(dr, 44100), level(stem('vocals')); loud['mix'] = level(mix)
    A = np.array([20 * np.log10(v / (np.percentile(v, 95) + 1e-9) + .03) / 30 for k, v in loud.items()]).T; Hm = cb.reshape(n, -1); rhythm = np.concatenate([drums['kick'], drums['snare']], 1)
    feats = np.concatenate([2.2 * A * np.array([.45 if k == 'vocals' else 1 for k in loud]), .9 * Hm / np.sqrt(meter), .35 * rhythm], 1); cost = np.zeros((n, n + 1)); cum, sq = np.cumsum(np.vstack([np.zeros(feats.shape[1]), feats]), 0), np.cumsum(np.concatenate([[0], (feats ** 2).sum(1)]))
    spread_ = lambda a, z: sq[z] - sq[a] - ((cum[z] - cum[a]) ** 2).sum() / (z - a); best = [0.0] + [1e18] * n; frm = [0] * (n + 1); price = .55 * float(np.median([spread_(a, min(n, a + 8)) for a in range(0, max(1, n - 8))]) + 1e-9)
    for z in range(1, n + 1):
        for a in range(max(0, z - 16), z):
            size = z - a; c = best[a] + spread_(a, z) + price * (1 + {8: 0, 16: .1, 4: .25, 12: .2}.get(size, .55 if size % 2 == 0 else 1.1) + (.6 if size < 4 and a > 0 and z < n else 0))
            if c < best[z]: best[z], frm[z] = c, a
    edges = [n]
    while edges[-1]: edges.append(frm[edges[-1]])
    edges = edges[::-1]; W_ = json.loads((W / 'words.json').read_text()); lyric = W_['words'] if isinstance(W_, dict) else []
    sections, kinds = [], []
    say = lambda a, z: [w for w in lyric if a <= where((w['start'] + w['end']) / 2) < z]
    for a, z in zip(edges, edges[1:]):
        prof = (A[a:z].mean(0), unit(np.array([Hm[a + i:z:4].mean(0) if a + i < z else Hm[a:z].mean(0) for i in range(4)]).ravel())); mine = say(a, z); letter = None
        for i, (p, h) in enumerate(kinds):
            if np.abs(p - prof[0]).max() < .33 and float(h @ prof[1]) > .9: letter = i; break
        if letter is None: kinds.append(prof); letter = len(kinds) - 1
        sections.append(dict(scale=[NAMES[s] for s in local(a, z)], id=f's{len(sections) + 1:02d}', kind=chr(65 + letter % 26), bar=a, bars=z - a, start=round(float(bars[a]), 3), end=round(float(bars[z]), 3), five=round(float(bars[min(z, a + 4)]), 3), bpm=round(float(60 * meter * (z - a) / (bars[z] - bars[a])), 2),
            sings=len(mine) >= 3, levels={k: round(float(v[a:z].mean() / (np.percentile(v, 95) + 1e-9)), 2) for k, v in loud.items()}, words=' '.join(w['word'] for w in mine)))
    voice = stem('vocals', 32000)
    if abs(tune) > .1:  # brought up or down as a whole to standard pitch, where Discobot's instruments are
        from pedalboard import time_stretch
        voice = time_stretch(voice[None].astype(np.float32), 32000, pitch_shift_in_semitones=-tune, high_quality=True, preserve_formants=True)[0][:len(voice)]
    sf.write(W / 'vocal-32000.wav', voice / max(1, np.abs(voice).max()), 32000, subtype='PCM_16')  # what the project file carries
    low = librosa.resample(voice, orig_sr=32000, target_sr=24000); sf.write(W / 'vocal-24000.wav', low / max(1, np.abs(low).max()), 24000, subtype='PCM_16')
    key_words = lambda s: set(s['words'].lower().replace(',', '').replace('.', '').split())
    for s in sections:
        same = [o for o in sections if o is not s and s['sings'] and o['sings'] and len(key_words(s) & key_words(o)) > .6 * min(len(key_words(s)), len(key_words(o)))]
        s['guess'] = ('intro' if s is sections[0] else 'ending' if s is sections[-1] else 'instrumental') if not s['sings'] else 'chorus' if same and s['levels']['mix'] >= .6 else 'refrain' if same else 'verse'
        if s['bars'] % 4 and s not in (sections[0], sections[-1]): doubts.append(f"section {s['id']} is {s['bars']} bars long: check its edges")

    # What each part plays, as the song files write it: [step, note, length, strength], a list for each bar.
    def played(p, a, z):
        ev = N[p]; out = [[] for _ in range(z - a)]; own = local(a, z)
        if not len(ev): return out
        s, e = where(ev[:, 0]) * steps, where(ev[:, 1]) * steps; floor = .3 if p != 'bass' else .25; seen = set()
        for x, y, (_, _, pitch, v) in sorted(zip(s, e, ev), key=lambda k: -k[2][3]):
            k = int(round(x)); b, st = divmod(k, steps)
            if not a <= b < z or v < floor or (int(pitch) % 12 not in own and v < .5) or (k, int(pitch)) in seen or loud[p][b] < .06 * np.percentile(loud[p], 95): continue
            seen.add((k, int(pitch))); out[b - a].append([st, name(pitch), max(1, int(round(y - x))), round(float(min(1, .35 + v)), 2)])
        for b in out: b.sort()
        return [[x for x in b if not (p == 'bass' and any(o is not x and o[0] == x[0] and o[3] > x[3] for o in b))] for b in out]
    for s in sections:
        a, z = s['bar'], s['bar'] + s['bars']; s['chords'] = [' '.join(chord(c) if i == 0 or c != row[i - 1] else '.' for i, c in enumerate(row)) for row in (seq[b * meter:(b + 1) * meter] for b in range(a, z))]
        s['parts'] = {p: played(p, a, z) for p in HARMONY + ['vocals'] if s['levels'][p] > .08}
        s['drums'] = {d: [[int(i) for i in np.where(v[b] > 0)[0]] for b in range(a, z)] for d, v in drums.items()} if s['levels']['drums'] > .08 else {}
        s['usual'] = {d: [int(i) for i in np.where((v[a:z] > 0).mean(0) >= .5)[0]] for d, v in drums.items()} if s['drums'] else {}
    # The one, asked again section by section: the low end should be heaviest, and the chords change, on it.
    lows = band(30, 160); bassy = librosa.onset.onset_strength(y=parts['bass'], sr=22050, hop_length=256)
    for s in sections:
        if s['levels']['bass'] < .2 or s['bars'] < 4: continue
        r = np.zeros(steps)
        for b in range(s['bar'], s['bar'] + s['bars']):
            for k in range(steps): c = int((bars[b] + (bars[b + 1] - bars[b]) * k / steps) * 22050 / 256); r[k] += bassy[max(0, c - 3):c + 4].max() if 0 <= c < len(bassy) - 4 else 0
        # A slip is less than a beat; a strong 3 is only a style.
        if (0 < r.argmax() < per or r.argmax() > steps - per) and r[r.argmax()] > 1.25 * r[0]: doubts.append(f"section {s['id']}: the bass strikes harder on step {int(r.argmax())} than on the 1. A phrase that starts early, or the bar line is out")
    other = [s for s in sections if set(s['scale']) != {NAMES[x] for x in scale}]
    if other: doubts.append('some sections use notes outside the key, and the voice is tuned to each section\'s own: ' + ', '.join(f"{s['id']} ({' '.join(x for x in s['scale'] if x not in {NAMES[y] for y in scale})})" for s in other))
    for w in lyric:
        b = float(where(w['start'])); w['bar'] = int(b); w['beat'] = round((b % 1) * meter, 2)
    weak = [w for w in lyric if min(w['fit'], w['sure']) < .35]
    if lyric and len(weak) > .15 * len(lyric): doubts.append(f'{len(weak)} of {len(lyric)} words are guesses: ' + ', '.join(f"{w['word']} ({w['start']:.0f}s)" for w in weak[:14]))
    out = dict(source=os.path.basename(SRC), seconds=round(total, 2), bpm=round(float(spread[1]), 2), bpmRange=[round(float(x), 2) for x in spread], signature=signature, beats=meter, stepsPerBar=steps, swing=round(swing, 3), key=f'{NAMES[key[0]]} {key[1]}', scale=[NAMES[s] for s in scale], cents=round(tune * 100),
        bars=[round(float(b), 4) for b in bars], sections=sections, lyrics=lyric, language=W_.get('language') if isinstance(W_, dict) else None, doubts=doubts)
    path.write_text(json.dumps(out)); R = [f"# {out['source']}", '', f"{int(total // 60)}:{int(total % 60):02d}, {out['key']}, {signature}, {spread[1]:.1f} BPM ({spread[0]:.1f} to {spread[2]:.1f}), swing {swing:.2f}, {tune * 100:+.0f} cents, {n} bars", '', '## Doubts', *([f'- {d}' for d in doubts] or ['- none']), '', '## Form', '', '| id | like | at | bars | BPM | guess | bass drums guitar piano other voice |', '|---|---|---|---|---|---|---|']
    for s in sections: R.append(f"| {s['id']} | {s['kind']} | {int(s['start'] // 60)}:{s['start'] % 60:04.1f} | {s['bars']} | {s['bpm']} | {s['guess']} | {' '.join(str(s['levels'][k]) for k in ('bass', 'drums', 'guitar', 'piano', 'other', 'vocals'))} |")
    for s in sections:
        R += ['', f"### {s['id']} {s['guess']} ({s['kind']})", '', 'Chords: ' + ' | '.join(s['chords'])]
        if s['usual']: R.append('Drums, most bars: ' + '; '.join(f'{d} {v}' for d, v in s['usual'].items()))
        if s['parts'].get('bass'): R.append('Bass: ' + ' | '.join(' '.join(f'{x[0]}:{x[1]}' for x in b) or '-' for b in s['parts']['bass']))
        if s['words']: R.append('Words: ' + s['words'])
    (W / 'report.md').write_text('\n'.join(R) + '\n', encoding='utf-8')


stage('split', 'stems/done', split)
stage('beats', 'beats.npz', beats)
stage('notes', 'notes.npz', notes)
stage('words', 'words.json', words)
REDO.add('music')
stage('music', 'analysis.json', music)
print((W / 'report.md').read_text(encoding='utf-8').split('### ')[0])
