# What a listener would make of recordings: python -I hear.py <model folder> <file.wav> ... Use it on the vocoder's part and on short cuts.
import sys, numpy as np, librosa, whisper
w = whisper.load_model('large-v3', download_root=sys.argv[1])
for f in sys.argv[2:]:
    y = librosa.load(f, sr=16000)[0]; r = w.transcribe((y / (np.abs(y).max() + 1e-9) * .9).astype(np.float32), language='en', temperature=0, condition_on_previous_text=False); print(f, '|', r['text'].strip()[:400])
