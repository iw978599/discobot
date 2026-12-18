import { BeatFeel, FallingBars, bandMean, type VisualizerMode } from '../services/visualizer';

// The pop-out visualizer's pictures (components/VisualizerButton.tsx opens the window). Each frame is drawn at a
// small size and scaled up, which keeps it cheap: the audio has the processor first. The beat moves things (a zoom,
// a twist, the colours turning), never the brightness of the whole picture, so nothing strobes. With reduced motion
// asked for, everything turns and travels at a third of the speed.

export interface Sound { wave: Float32Array; bands: number[]; beat: BeatFeel }

const MAX_WIDTH = 640;
const TAU = Math.PI * 2;

export class VisualizerScenes {
  private pen: CanvasRenderingContext2D;
  // the frame before, for the pictures that leave a trail
  private trail: HTMLCanvasElement;
  private trailPen: CanvasRenderingContext2D;
  // the plasma's own tiny picture, scaled up
  private field: HTMLCanvasElement;
  private fieldPen: CanvasRenderingContext2D;
  private fieldImage: ImageData | null = null;
  private bars = new FallingBars();
  private time = 0;
  private hue = 0;
  private spin = 0;
  private travel = 0;
  private lastMode: VisualizerMode | null = null;

  constructor(private canvas: HTMLCanvasElement, private gentle: boolean) {
    const made = (width = 1, height = 1) => { const c = canvas.ownerDocument.createElement('canvas'); c.width = width; c.height = height; return c; };
    this.pen = canvas.getContext('2d')!;
    this.trail = made();
    this.trailPen = this.trail.getContext('2d')!;
    this.field = made(128, 72);
    this.fieldPen = this.field.getContext('2d')!;
  }

  // One frame. `seconds` is the time since the last.
  draw(mode: VisualizerMode, sound: Sound, seconds: number) {
    const { canvas } = this;
    const ratio = canvas.ownerDocument.defaultView?.devicePixelRatio || 1;
    const shown = Math.max(1, canvas.clientWidth * ratio), scale = Math.min(1, MAX_WIDTH / shown);
    const width = Math.max(1, Math.round(shown * scale)), height = Math.max(1, Math.round(canvas.clientHeight * ratio * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = this.trail.width = width;
      canvas.height = this.trail.height = height;
    }
    const pace = this.gentle ? 0.35 : 1, dt = Math.min(0.1, seconds);
    const bass = bandMean(sound.bands, 0, 4), mid = bandMean(sound.bands, 4, 14), treble = bandMean(sound.bands, 14, sound.bands.length);
    this.time += dt * pace;
    this.hue = (this.hue + dt * pace * (25 + 140 * mid + 220 * sound.beat.pulse)) % 360;
    this.spin += dt * pace * (0.25 + 1.4 * bass + 2.5 * sound.beat.pulse);
    this.travel += dt * pace * (0.4 + 2.2 * bass);
    if (mode !== this.lastMode) { this.pen.fillStyle = '#000'; this.pen.fillRect(0, 0, width, height); this.lastMode = mode; }
    const at = { width, height, bass, mid, treble, sound, dt, pace };
    if (mode === 'kaleidoscope') this.kaleidoscope(at);
    else if (mode === 'plasma') this.plasma(at);
    else if (mode === 'tunnel') this.tunnel(at);
    else if (mode === 'bars') this.rainbowBars(at);
    else this.liquidScope(at);
  }

  // The frame before drawn back over this one, zoomed and turned, and a little darker: the trail.
  private feedback(width: number, height: number, zoom: number, turn: number, keep: number) {
    const { pen, trail, trailPen } = this;
    trailPen.globalCompositeOperation = 'copy';
    trailPen.drawImage(this.canvas, 0, 0);
    pen.save();
    pen.globalCompositeOperation = 'copy';
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, width, height);
    pen.globalCompositeOperation = 'source-over';
    pen.globalAlpha = keep;
    pen.translate(width / 2, height / 2);
    pen.rotate(turn);
    pen.scale(zoom, zoom);
    pen.drawImage(trail, -width / 2, -height / 2);
    pen.restore();
  }

  // The wave as a ring of petals, mirrored into eight slices that turn, over a trail that zooms in on the beat.
  private kaleidoscope({ width, height, bass, sound, pace }: Frame) {
    this.feedback(width, height, 1.015 + 0.05 * sound.beat.pulse * pace, 0.012 * pace + 0.03 * bass * pace, 0.93);
    const { pen } = this, wave = sound.wave, span = Math.min(wave.length, 256), radius = Math.min(width, height) * (0.18 + 0.12 * bass);
    pen.save();
    pen.translate(width / 2, height / 2);
    pen.globalCompositeOperation = 'lighter';
    pen.lineWidth = Math.max(1, width / 260);
    for (let slice = 0; slice < 8; slice++) {
      pen.save();
      pen.rotate(this.spin + slice * TAU / 8);
      if (slice % 2) pen.scale(1, -1);
      pen.strokeStyle = `hsla(${(this.hue + slice * 45) % 360}, 100%, 60%, 0.85)`;
      pen.beginPath();
      for (let i = 0; i < span; i++) {
        const angle = i / span * TAU / 8, r = radius * (1 + 1.6 * wave[i * Math.floor(wave.length / span)]);
        const x = Math.cos(angle) * r, y = Math.sin(angle) * r;
        if (i === 0) pen.moveTo(x, y); else pen.lineTo(x, y);
      }
      pen.stroke();
      pen.restore();
    }
    pen.restore();
  }

  // A melting field of colour, its waves stirred by the bass, the middle and the treble.
  private plasma({ width, height, bass, mid, treble, sound }: Frame) {
    const { field, fieldPen } = this, w = field.width, h = field.height;
    this.fieldImage ??= fieldPen.createImageData(w, h);
    const data = this.fieldImage.data, t = this.time;
    const k1 = 0.09 + 0.08 * bass, k2 = 0.07 + 0.07 * mid, k3 = 0.05 + 0.1 * treble, shift = this.hue / 57.3 + sound.beat.pulse * 0.8;
    const cx = w / 2 + Math.sin(t * 0.7) * w * 0.3, cy = h / 2 + Math.cos(t * 0.9) * h * 0.3;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = Math.sin(x * k1 + t * 1.7) + Math.sin(y * k2 - t * 1.3) + Math.sin((x + y) * k3 + t * 0.6)
          + Math.sin(Math.hypot(x - cx, y - cy) * (0.12 + 0.1 * bass) - t * 2.4);
        const p = (y * w + x) * 4, a = v * Math.PI / 2 + shift;
        data[p] = 128 + 127 * Math.sin(a);
        data[p + 1] = 128 + 127 * Math.sin(a + 2.1 + mid * 2);
        data[p + 2] = 128 + 127 * Math.sin(a + 4.2 + treble * 3);
        data[p + 3] = 255;
      }
    }
    fieldPen.putImageData(this.fieldImage, 0, 0);
    this.pen.save();
    this.pen.globalCompositeOperation = 'copy';
    this.pen.imageSmoothingEnabled = true;
    this.pen.drawImage(field, 0, 0, width, height);
    this.pen.restore();
  }

  // Rings of the spectrum flying out of the middle, each a different colour, turning with the beat.
  private tunnel({ width, height, sound }: Frame) {
    const { pen } = this, bands = sound.bands, rings = 18, reach = Math.hypot(width, height) / 2;
    pen.save();
    pen.globalCompositeOperation = 'source-over';
    pen.fillStyle = 'rgba(0, 0, 0, 0.28)';
    pen.fillRect(0, 0, width, height);
    pen.translate(width / 2, height / 2);
    pen.globalCompositeOperation = 'lighter';
    pen.lineWidth = Math.max(1, width / 220);
    for (let ring = 0; ring < rings; ring++) {
      const depth = ((ring + this.travel * 3) % rings) / rings, radius = Math.pow(depth, 2.2) * reach;
      pen.strokeStyle = `hsla(${(this.hue + ring * 20) % 360}, 100%, ${45 + 20 * depth}%, ${0.25 + 0.75 * depth})`;
      pen.beginPath();
      const points = 48, turn = this.spin * (ring % 2 ? 1 : -1) * 0.6;
      for (let i = 0; i <= points; i++) {
        const angle = i / points * TAU + turn, level = bands[Math.floor((i % points) / points * bands.length)] ?? 0;
        const r = radius * (1 + 0.35 * level), x = Math.cos(angle) * r, y = Math.sin(angle) * r;
        if (i === 0) pen.moveTo(x, y); else pen.lineTo(x, y);
      }
      pen.stroke();
    }
    pen.restore();
  }

  // Bars of every colour of the rainbow, the rainbow turning, with peak caps, a reflection and a glowing trail.
  private rainbowBars({ width, height, sound, dt }: Frame) {
    const { pen, bars } = this;
    bars.update(sound.bands, dt);
    pen.save();
    pen.globalCompositeOperation = 'source-over';
    pen.fillStyle = 'rgba(0, 0, 0, 0.35)';
    pen.fillRect(0, 0, width, height);
    const count = bars.bars.length, gap = Math.max(1, width / 300), each = width / count, floor = height * 0.72, block = Math.max(2, height / 50);
    for (let band = 0; band < count; band++) {
      const hue = (this.hue + band * 360 / count) % 360, x = band * each + gap, w = each - gap * 2, tall = bars.bars[band] * floor * 0.95;
      pen.fillStyle = `hsl(${hue}, 100%, 55%)`;
      for (let y = floor - block; y > floor - tall; y -= block + gap) pen.fillRect(x, y, w, block);
      pen.fillStyle = `hsla(${hue}, 100%, 55%, 0.22)`;
      pen.fillRect(x, floor + gap, w, tall * 0.35);
      pen.fillStyle = `hsl(${(hue + 180) % 360}, 100%, 85%)`;
      pen.fillRect(x, floor - bars.peaks[band] * floor * 0.95 - block, w, Math.max(2, block / 2));
    }
    pen.restore();
  }

  // The wave as a thick glowing line, smeared outward into a trail of turning colour.
  private liquidScope({ width, height, sound, pace }: Frame) {
    this.feedback(width, height, 1.02 + 0.03 * sound.beat.pulse * pace, 0.004 * pace, 0.9);
    const { pen } = this, wave = sound.wave;
    let start = 0;
    const span = Math.min(wave.length >> 1, 512);
    for (let i = 1; i < span; i++) if (wave[i - 1] <= 0 && wave[i] > 0) { start = i; break; }
    pen.save();
    pen.globalCompositeOperation = 'lighter';
    pen.lineWidth = Math.max(2, width / 160);
    pen.lineJoin = 'round';
    for (const [offset, flip] of [[0, 1], [120, -1]] as const) {
      pen.strokeStyle = `hsla(${(this.hue + offset) % 360}, 100%, 60%, 0.9)`;
      pen.beginPath();
      for (let i = 0; i < span; i++) {
        const x = i / (span - 1) * width, y = height / 2 + flip * Math.max(-1, Math.min(1, wave[start + i] ?? 0)) * height * 0.42;
        if (i === 0) pen.moveTo(x, y); else pen.lineTo(x, y);
      }
      pen.stroke();
    }
    pen.restore();
  }
}

interface Frame { width: number; height: number; bass: number; mid: number; treble: number; sound: Sound; dt: number; pace: number }
