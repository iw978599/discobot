// Steadier audio: this browser's choice, never the project's (asked for 2026-12-17). Off, the app
// asks the browser for the quickest response it can give (`latencyHint: 'interactive'`), which the
// owner chose to keep. On, it asks for the larger buffer a browser uses for playing media
// (`'playback'`): a key is heard a little later, and a computer that falls behind now and then has
// more room before a gap is heard. The buffer is fixed when the page makes its audio context, so a
// change is used from the next time the page is opened.
//
// Chrome's `renderSizeHint` (a larger block, not only a larger buffer) is not used: the Hall and the
// shared delay are loops of native nodes whose lengths count Chrome's 128-frame block
// (`HALL_QUANTUM`), and another block size would retune them.

const KEY = 'discobot_audio_steady_v1';

export function steadyAudio(): boolean {
  try { return localStorage.getItem(KEY) === 'on'; } catch { return false; }
}

export function setSteadyAudio(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch { /* storage refused: the choice lasts for this visit only */ }
}

export const latencyHint = (steady: boolean): AudioContextLatencyCategory => (steady ? 'playback' : 'interactive');
