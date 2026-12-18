import { useEffect, useRef, useState } from 'react';
import { BeatFeel, VISUALIZER_MODES, VISUALIZER_NAMES, bandMean, nextMode, spectrumBands, type VisualizerMode } from '../services/visualizer';
import { VisualizerScenes } from './visualizerScenes';
import './VisualizerButton.css';

const BANDS = 32;
const HINT = '← → change the picture · double-click for full screen';

// "Visualizer": the sound of the whole mix as pictures in a window of its own (asked for 2026-12-18), one that
// stays on top where the browser can (Document Picture-in-Picture), else an ordinary pop-up. The window's page is
// made here, from this page: nothing is loaded from anywhere. `source` is the main analyser, asked each frame,
// since the audio is made only when it first sounds. Nothing is saved; the picture last chosen is this visit's.
export default function VisualizerButton({ source }: { source: () => AnalyserNode | null }) {
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const shown = useRef<Window | null>(null);
  const mode = useRef<VisualizerMode>(VISUALIZER_MODES[0]);
  const [trouble, setTrouble] = useState('');

  // Leaving the page takes the window with it.
  useEffect(() => {
    const close = () => { if (shown.current && !shown.current.closed) shown.current.close(); };
    window.addEventListener('pagehide', close);
    return () => window.removeEventListener('pagehide', close);
  }, []);

  const open = async () => {
    setTrouble('');
    if (shown.current && !shown.current.closed) { shown.current.focus(); return; }
    let target: Window | null = null;
    const pip = (window as unknown as { documentPictureInPicture?: { requestWindow(options: { width: number; height: number }): Promise<Window> } }).documentPictureInPicture;
    try { if (pip) target = await pip.requestWindow({ width: 560, height: 315 }); } catch { target = null; }
    target ??= window.open('', 'discobot-visualizer', 'popup,width=560,height=315');
    if (!target) { setTrouble('The browser stopped the window from opening. Allow pop-ups for this site and try again.'); return; }
    shown.current = target;
    runVisualizer(target, () => sourceRef.current(), mode);
  };

  return (
    <span className="visualizer-open">
      <button type="button" className="rack-btn" onClick={() => { void open(); }} title="Open the sound of the whole mix as pictures in a window of its own">
        Visualizer
      </button>
      {trouble && <span className="visualizer-trouble" role="alert">{trouble}</span>}
    </span>
  );
}

// Builds the window's page and draws into it every frame until it is closed.
function runVisualizer(target: Window, source: () => AnalyserNode | null, mode: { current: VisualizerMode }) {
  const doc = target.document;
  doc.title = 'Discobot Visualizer';
  doc.body.replaceChildren();
  Object.assign(doc.documentElement.style, { height: '100%', background: '#000' });
  Object.assign(doc.body.style, { margin: '0', height: '100%', overflow: 'hidden', background: '#000', cursor: 'pointer', fontFamily: 'system-ui, sans-serif' });
  const canvas = doc.createElement('canvas');
  Object.assign(canvas.style, { display: 'block', width: '100vw', height: '100vh', imageRendering: 'auto' });
  canvas.setAttribute('role', 'img');
  canvas.tabIndex = 0;
  const label = doc.createElement('div');
  label.setAttribute('aria-live', 'polite');
  Object.assign(label.style, {
    position: 'fixed', left: '12px', bottom: '10px', color: '#fff', font: '600 13px system-ui, sans-serif', letterSpacing: '0.08em',
    textShadow: '0 0 6px #000, 0 0 2px #000', transition: 'opacity 0.6s', pointerEvents: 'none', textTransform: 'uppercase',
  });
  doc.body.append(canvas, label);

  const gentle = target.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const scenes = new VisualizerScenes(canvas, gentle), beat = new BeatFeel();
  let wave = new Float32Array(1024), spectrum = new Float32Array(1024), last = target.performance.now(), labelUntil = 0, idle = false;
  const say = (text: string, seconds = 2.5) => { label.textContent = text; label.style.opacity = '1'; labelUntil = target.performance.now() + seconds * 1000; };
  const choose = (step: number) => {
    mode.current = nextMode(mode.current, step);
    canvas.setAttribute('aria-label', `Visualizer: ${VISUALIZER_NAMES[mode.current]}`);
    say(VISUALIZER_NAMES[mode.current]);
  };
  canvas.setAttribute('aria-label', `Visualizer: ${VISUALIZER_NAMES[mode.current]}`);
  say(`${VISUALIZER_NAMES[mode.current]} · ${HINT}`, 4);

  doc.addEventListener('keydown', event => {
    if (event.key === 'ArrowRight' || event.key === ' ') { choose(1); event.preventDefault(); }
    else if (event.key === 'ArrowLeft') { choose(-1); event.preventDefault(); }
    else if (event.key === 'f' || event.key === 'F') void toggleFull();
  });
  canvas.addEventListener('click', () => choose(1));
  canvas.addEventListener('dblclick', () => { void toggleFull(); });
  const toggleFull = async () => {
    try { if (doc.fullscreenElement) await doc.exitFullscreen(); else await doc.documentElement.requestFullscreen(); } catch { /* a picture-in-picture window cannot go full screen */ }
  };

  const frame = (now: number) => {
    if (target.closed) return;
    const seconds = (now - last) / 1000;
    last = now;
    const analyser = source();
    let bands: number[];
    if (analyser) {
      if (wave.length !== analyser.fftSize) wave = new Float32Array(analyser.fftSize);
      if (spectrum.length !== analyser.frequencyBinCount) spectrum = new Float32Array(analyser.frequencyBinCount);
      analyser.getFloatTimeDomainData(wave);
      analyser.getFloatFrequencyData(spectrum);
      bands = spectrumBands(spectrum, analyser.context.sampleRate, BANDS);
    } else {
      wave.fill(0);
      bands = Array(BANDS).fill(0);
    }
    beat.update(bandMean(bands, 0, 4), seconds);
    // With nothing sounding yet the pictures still drift, and say how to start them.
    const quiet = !analyser || bands.every(level => level === 0);
    if (quiet && !idle && now > labelUntil) { idle = true; label.textContent = 'Press Play in Discobot'; label.style.opacity = '0.8'; }
    if (!quiet && idle) { idle = false; label.style.opacity = '0'; }
    if (!idle && now > labelUntil) label.style.opacity = '0';
    scenes.draw(mode.current, { wave, bands, beat }, seconds);
    target.requestAnimationFrame(frame);
  };
  target.requestAnimationFrame(frame);
  canvas.focus();
}
