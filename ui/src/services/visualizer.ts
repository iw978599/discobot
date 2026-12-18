// The pop-out visualizer's arithmetic (asked for 2026-12-18: "a pop out winamp style visualizer ... psychedelic
// as hell"): the spectrum gathered into bands, bars that fall and peaks that hang, and a beat felt in the bass.
// Plain functions and small objects, so the drawing (components/visualizerScenes.ts) stays free of them and they
// can be tested without a canvas.

export const FLOOR_DB = -95, CEILING_DB = -15;

// `count` bands from `low` to `high` Hz, spaced as the ear hears them, each the loudest bin in it, 0 to 1.
export function spectrumBands(spectrum: Float32Array, sampleRate: number, count: number, low = 40, high = 16000): number[] {
  const nyquist = sampleRate / 2, bins = spectrum.length;
  const bandOf = (band: number) => low * Math.pow(high / low, band / count);
  return Array.from({ length: count }, (_, band) => {
    const from = Math.max(0, Math.floor(bandOf(band) / nyquist * bins));
    const to = Math.min(bins - 1, Math.max(from, Math.ceil(bandOf(band + 1) / nyquist * bins)));
    let loudest = -Infinity;
    for (let bin = from; bin <= to; bin++) loudest = Math.max(loudest, spectrum[bin]);
    return Number.isFinite(loudest) ? Math.max(0, Math.min(1, (loudest - FLOOR_DB) / (CEILING_DB - FLOOR_DB))) : 0;
  });
}

// Bars that jump up at once and fall back slowly, and peak caps that hang a moment then drop.
export class FallingBars {
  bars: number[] = [];
  peaks: number[] = [];
  private held: number[] = [];
  constructor(private fall = 1.6, private peakHold = 0.5, private peakFall = 0.6) {}
  update(levels: number[], seconds: number) {
    const dt = Math.max(0, Math.min(0.1, seconds));
    levels.forEach((level, band) => {
      const bar = Math.max(level, (this.bars[band] ?? 0) - this.fall * dt);
      this.bars[band] = bar;
      if (bar >= (this.peaks[band] ?? 0)) { this.peaks[band] = bar; this.held[band] = this.peakHold; }
      else if ((this.held[band] ?? 0) > 0) this.held[band] -= dt;
      else this.peaks[band] = Math.max(bar, this.peaks[band] - this.peakFall * dt);
    });
    this.bars.length = this.peaks.length = this.held.length = levels.length;
  }
}

// A beat felt in the bass: the low band against its own recent average. `pulse` jumps to 1 on a beat and dies
// away; `energy` is the low band now. Two beats are at least `gap` seconds apart, so the pictures never strobe.
export class BeatFeel {
  pulse = 0;
  energy = 0;
  private average = 0;
  private since = 1;
  constructor(private gap = 0.28, private decay = 3.5) {}
  update(bass: number, seconds: number): boolean {
    const dt = Math.max(0, Math.min(0.1, seconds));
    this.energy = bass;
    this.since += dt;
    this.pulse = Math.max(0, this.pulse - this.decay * dt);
    const beat = bass > 0.35 && bass > this.average * 1.25 && this.since >= this.gap;
    this.average += (bass - this.average) * Math.min(1, dt * 2.5);
    if (beat) { this.pulse = 1; this.since = 0; }
    return beat;
  }
}

// The mean of some bands: how much bass, middle or treble there is.
export const bandMean = (bands: number[], from: number, to: number): number => {
  const slice = bands.slice(Math.max(0, from), Math.min(bands.length, to));
  return slice.length ? slice.reduce((sum, value) => sum + value, 0) / slice.length : 0;
};

// The pictures, in the order the arrow keys go through them.
export const VISUALIZER_MODES = ['kaleidoscope', 'plasma', 'tunnel', 'warp', 'vortex', 'bars', 'scope'] as const;
export type VisualizerMode = typeof VISUALIZER_MODES[number];
export const VISUALIZER_NAMES: Record<VisualizerMode, string> = {
  kaleidoscope: 'Kaleidoscope', plasma: 'Plasma', tunnel: 'Tunnel', warp: 'Warp Speed', vortex: 'Vortex', bars: 'Rainbow Bars', scope: 'Liquid Scope',
};
export const nextMode = (mode: VisualizerMode, step: number): VisualizerMode =>
  VISUALIZER_MODES[(VISUALIZER_MODES.indexOf(mode) + step + VISUALIZER_MODES.length) % VISUALIZER_MODES.length];
