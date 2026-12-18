import { BeatFeel, FallingBars, bandMean, type VisualizerMode } from '../services/visualizer';

// The pop-out visualizer's pictures (components/VisualizerButton.tsx opens the window). Each frame is drawn at a
// small size and scaled up, which keeps it cheap: the audio has the processor first.
// Movement is big on purpose (asked for 2026-12-18: "big and exaggerated"): the bass is a kick that jumps at once
// and falls slowly, and every beat, or every few seconds without one, is a lurch: the spin is thrown, maybe the
// other way, the middle jumps somewhere new and the shapes change their number of sides. The beat moves things,
// never the brightness of the whole picture, so nothing strobes. With reduced motion asked for, everything turns
// and travels at a third of the speed and the lurches are gentle.

export interface Sound { wave: Float32Array; bands: number[]; beat: BeatFeel }

const MAX_WIDTH = 640;
const TAU = Math.PI * 2;
const STARS = 260;
const MAX_SPARKS = 320;
const LURCH_EVERY = 2.4;

interface Star { angle: number; depth: number; hue: number }
interface Spark { x: number; y: number; vx: number; vy: number; hue: number; life: number }

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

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
  private kick = 0;
  private throwSpin = 0;
  private direction = 1;
  private turning = 1;
  private sinceLurch = 0;
  private lastPulse = 0;
  private centre = { x: 0, y: 0 };
  private aim = { x: 0, y: 0 };
  private slices = 8;
  // the plasma's colours: a phase for red, green and blue, drifting, and moving to new ones on each lurch
  private palette = [0, 2.1, 4.2];
  private paletteAim = [0, 2.1, 4.2];
  private sides = 6;
  private shocks: number[] = [];
  private stars: Star[] = [];
  private sparks: Spark[] = [];
  private lastMode: VisualizerMode | null = null;

  constructor(private canvas: HTMLCanvasElement, private gentle: boolean) {
    const made = (width = 1, height = 1) => { const c = canvas.ownerDocument.createElement('canvas'); c.width = width; c.height = height; return c; };
    this.pen = canvas.getContext('2d')!;
    this.trail = made();
    this.trailPen = this.trail.getContext('2d')!;
    this.field = made(128, 72);
    this.fieldPen = this.field.getContext('2d')!;
    for (let i = 0; i < STARS; i++) this.stars.push({ angle: Math.random() * TAU, depth: Math.random(), hue: Math.random() * 360 });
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
    const pace = this.gentle ? 0.35 : 1, dt = Math.min(0.1, seconds), step = dt * pace;
    const bass = bandMean(sound.bands, 0, 4), mid = bandMean(sound.bands, 4, 14), treble = bandMean(sound.bands, 14, sound.bands.length);
    const pulse = sound.beat.pulse;
    // The kick: the bass made louder, jumping up at once and falling back slowly.
    const loud = Math.min(1, Math.pow(bass, 0.8) * 1.5);
    this.kick = loud > this.kick ? loud : Math.max(0, this.kick - dt * 1.6);
    const hit = pulse > this.lastPulse + 0.5;
    this.lastPulse = pulse;
    this.sinceLurch += dt;
    if (hit || this.sinceLurch > LURCH_EVERY) this.lurch(width, height);
    this.throwSpin *= Math.exp(-dt * 2.2);
    this.turning += (this.direction - this.turning) * Math.min(1, dt * 3);
    this.centre.x += (this.aim.x - this.centre.x) * Math.min(1, step * 2.5);
    this.centre.y += (this.aim.y - this.centre.y) * Math.min(1, step * 2.5);
    for (let i = this.shocks.length - 1; i >= 0; i--) if ((this.shocks[i] += step * 1.6) > 1) this.shocks.splice(i, 1);
    this.time += step;
    this.hue = (this.hue + step * (40 + 200 * mid + 360 * pulse)) % 360;
    this.spin += step * this.turning * (0.5 + 3 * this.kick + this.throwSpin);
    this.travel += step * (0.5 + 5 * this.kick + 3 * pulse);
    if (mode !== this.lastMode) { this.pen.fillStyle = '#000'; this.pen.fillRect(0, 0, width, height); this.lastMode = mode; this.sparks = []; }
    const at: Frame = { width, height, size: Math.min(width, height), bass, mid, treble, sound, pulse: pulse * pace, kick: this.kick, step, hit, pace };
    if (mode === 'kaleidoscope') this.kaleidoscope(at);
    else if (mode === 'plasma') this.plasma(at);
    else if (mode === 'tunnel') this.tunnel(at);
    else if (mode === 'warp') this.warp(at);
    else if (mode === 'vortex') this.vortex(at);
    else if (mode === 'bars') this.rainbowBars(at);
    else this.liquidScope(at);
  }

  // A lurch: the spin thrown, perhaps the other way, the middle somewhere new, the shapes another number of sides.
  private lurch(width: number, height: number) {
    const reach = this.gentle ? 0.06 : 0.22;
    this.sinceLurch = 0;
    if (Math.random() < 0.45) this.direction = -this.direction;
    this.throwSpin = (this.gentle ? 1 : 4) + Math.random() * (this.gentle ? 1 : 5);
    this.aim = { x: (Math.random() * 2 - 1) * width * reach, y: (Math.random() * 2 - 1) * height * reach };
    this.slices = pick([6, 8, 10, 12, 16]);
    this.paletteAim = this.paletteAim.map(phase => phase + 1 + Math.random() * 4);
    this.sides = pick([3, 4, 5, 6, 8, 32]);
    this.shocks.push(0);
  }

  // The frame before drawn back over this one around the middle, zoomed and turned, a little darker and its colours
  // turned by `hueShift` degrees: the trail shimmers through the rainbow as it fades instead of going grey.
  private feedback(width: number, height: number, zoom: number, turn: number, keep: number, hueShift = 0) {
    const { pen, trail, trailPen } = this, cx = width / 2 + this.centre.x, cy = height / 2 + this.centre.y;
    trailPen.globalCompositeOperation = 'copy';
    trailPen.drawImage(this.canvas, 0, 0);
    pen.save();
    pen.globalCompositeOperation = 'copy';
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, width, height);
    pen.globalCompositeOperation = 'source-over';
    pen.globalAlpha = keep;
    // Only the hue: saturating as well, frame after frame, pressed every colour into flat red and green.
    if (hueShift) pen.filter = `hue-rotate(${hueShift}deg)`;
    pen.translate(cx, cy);
    pen.rotate(turn);
    pen.scale(zoom, zoom);
    pen.drawImage(trail, -cx, -cy);
    pen.restore();
  }

  private fade(width: number, height: number, amount: number) {
    const { pen } = this;
    pen.save();
    pen.globalCompositeOperation = 'source-over';
    pen.fillStyle = `rgba(0, 0, 0, ${amount})`;
    pen.fillRect(0, 0, width, height);
    pen.restore();
  }

  // The wave as petals reaching for the edges, mirrored into slices whose number changes on the beat, over a trail
  // that punches in on every beat and is flung round with the spin.
  private kaleidoscope({ width, height, size, sound, pulse, kick, pace }: Frame) {
    this.feedback(width, height, 1.03 + 0.04 * kick * pace + 0.16 * pulse, (0.02 + 0.03 * kick + 0.14 * pulse) * pace * this.turning, 0.78, 14 * pace);
    const { pen } = this, wave = sound.wave, span = Math.min(wave.length, 256), slices = this.slices;
    pen.save();
    pen.translate(width / 2 + this.centre.x, height / 2 + this.centre.y);
    pen.scale(1 + 0.45 * pulse, 1 + 0.45 * pulse);
    pen.lineJoin = 'round';
    // Two rings of petals, the inner turning hard against the outer, each glowing in its own colours.
    for (const [ring, reach, turn] of [[0, 0.2 + 0.4 * kick, 1.6], [1, 0.45 + 0.35 * kick, -1]] as const) {
      pen.lineWidth = Math.max(2, width / (ring ? 160 : 110));
      for (let slice = 0; slice < slices; slice++) {
        pen.save();
        pen.rotate(this.spin * turn + slice * TAU / slices);
        if (slice % 2) pen.scale(1, -1);
        const hue = (this.hue + slice * 360 / slices + ring * 150) % 360;
        pen.strokeStyle = `hsla(${hue}, 100%, 52%, 0.85)`;
        pen.fillStyle = `hsla(${(hue + 60) % 360}, 100%, 35%, 0.06)`;
        pen.shadowColor = `hsl(${hue}, 100%, 45%)`;
        pen.shadowBlur = size / 140;
        pen.beginPath();
        pen.moveTo(0, 0);
        for (let i = 0; i < span; i++) {
          const angle = i / span * TAU / slices, swing = Math.max(-0.9, Math.min(2.5, 3.5 * wave[i * Math.floor(wave.length / span)]));
          const r = size * reach * (1 + swing);
          pen.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
        }
        pen.closePath();
        // Laid over, not added: added up, the petals crossing in the middle and the trail burned it white.
        pen.fill();
        pen.stroke();
        pen.restore();
      }
    }
    pen.restore();
  }

  // A melting field of colour with spiral arms turning through it, punched in on the beat and swaying as a whole.
  private plasma({ width, height, bass, mid, treble, pulse, kick, step }: Frame) {
    const { field, fieldPen } = this, w = field.width, h = field.height;
    this.fieldImage ??= fieldPen.createImageData(w, h);
    const data = this.fieldImage.data, t = this.time * 1.6, arms = Math.round(this.slices / 2);
    const zoom = 1 - 0.5 * pulse, k1 = 0.09 + 0.12 * bass, k2 = 0.07 + 0.1 * mid, k3 = 0.25 + 0.35 * kick;
    const swirl = this.spin * 2, shift = pulse * 2;
    // The palette eases to its aim and keeps drifting, each colour at its own speed, so the scheme itself changes.
    this.palette = this.palette.map((phase, i) => phase + (this.paletteAim[i] - phase) * Math.min(1, step * 1.2) + step * (0.3 + 0.25 * i));
    const [red, green, blue] = this.palette;
    const cx = w / 2 + Math.sin(t * 0.7) * w * 0.3 + this.centre.x / width * w, cy = h / 2 + Math.cos(t * 0.9) * h * 0.3 + this.centre.y / height * h;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (x - cx) * zoom, dy = (y - cy) * zoom, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        const v = Math.sin(dx * k1 + t * 2.2) + Math.sin(dy * k2 - t * 1.7)
          + 1.4 * Math.sin(a * arms + r * k3 - swirl) + Math.sin(r * (0.15 + 0.3 * bass) - t * 5);
        const p = (y * w + x) * 4, angle = v * Math.PI / 2 + shift;
        data[p] = 128 + 127 * Math.sin(angle + red);
        data[p + 1] = 128 + 127 * Math.sin(angle * 1.3 + green + mid * 3);
        data[p + 2] = 128 + 127 * Math.sin(angle * 0.7 + blue + treble * 4);
        data[p + 3] = 255;
      }
    }
    fieldPen.putImageData(this.fieldImage, 0, 0);
    // Drawn bigger than the window so the sway never shows a corner.
    const { pen } = this, sway = Math.sin(this.spin * 0.6) * 0.35, grow = 2.1 + 0.5 * kick;
    pen.save();
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, width, height);
    pen.imageSmoothingEnabled = true;
    pen.translate(width / 2, height / 2);
    pen.rotate(sway);
    pen.scale(grow, grow);
    pen.drawImage(field, -width / 2, -height / 2, width, height);
    pen.restore();
  }

  // Flying down a tube that bends, its rings shapes of the spectrum whose sides change on the beat, and a shock
  // ring thrown out from the middle on every beat.
  private tunnel({ width, height, sound, kick }: Frame) {
    this.fade(width, height, 0.3);
    const { pen } = this, bands = sound.bands, rings = 22, reach = Math.hypot(width, height) / 2, sides = this.sides;
    const bendX = Math.sin(this.time * 0.9) * width * 0.45 + this.centre.x * 2, bendY = Math.cos(this.time * 1.2) * height * 0.4 + this.centre.y * 2;
    pen.save();
    pen.translate(width / 2, height / 2);
    pen.globalCompositeOperation = 'lighter';
    pen.lineJoin = 'round';
    for (let ring = 0; ring < rings; ring++) {
      const depth = ((ring + this.travel * 4) % rings) / rings, radius = Math.pow(depth, 2.4) * reach * 1.4;
      // The far rings are pulled toward the bend, the near ones stay round the middle: the tube curves away.
      const far = Math.pow(1 - depth, 2), ox = bendX * far, oy = bendY * far;
      pen.lineWidth = 1 + depth * width / 70;
      pen.strokeStyle = `hsla(${(this.hue + ring * 25) % 360}, 100%, ${45 + 20 * depth}%, ${0.2 + 0.8 * depth})`;
      pen.beginPath();
      const points = Math.max(sides, 48), turn = this.spin * (ring % 2 ? 1 : -1) * (0.6 + depth);
      for (let i = 0; i <= points; i++) {
        const corner = Math.floor(i / points * sides) / sides, along = (i / points * sides) % 1;
        const angle = corner * TAU + turn, next = angle + TAU / sides;
        const level = bands[Math.floor((i % points) / points * bands.length)] ?? 0;
        const r = radius * (1 + 0.9 * level + 0.25 * kick);
        const x = ox + (Math.cos(angle) * (1 - along) + Math.cos(next) * along) * r, y = oy + (Math.sin(angle) * (1 - along) + Math.sin(next) * along) * r;
        if (i === 0) pen.moveTo(x, y); else pen.lineTo(x, y);
      }
      pen.stroke();
    }
    for (const age of this.shocks) {
      pen.lineWidth = Math.max(2, width / 40) * (1 - age);
      pen.strokeStyle = `hsla(${(this.hue + 180) % 360}, 100%, 65%, ${0.8 * (1 - age)})`;
      pen.beginPath();
      pen.arc(this.centre.x, this.centre.y, age * reach * 1.3, 0, TAU);
      pen.stroke();
    }
    pen.restore();
  }

  // Stars streaking out past the eye from a middle that jumps about, faster with the bass, swirling with the spin.
  private warp({ width, height, size, sound, step, kick, pulse }: Frame) {
    this.fade(width, height, 0.22);
    const { pen } = this, reach = Math.hypot(width, height) * 0.6, speed = 0.15 + 2.6 * kick + 3 * pulse, twist = this.turning * (0.6 + this.throwSpin * 0.25);
    pen.save();
    pen.translate(width / 2 + this.centre.x * 1.5, height / 2 + this.centre.y * 1.5);
    pen.globalCompositeOperation = 'lighter';
    pen.lineCap = 'round';
    for (const star of this.stars) {
      const before = star.depth * star.depth * reach, from = star.angle;
      star.depth += step * speed * (0.25 + star.depth);
      star.angle += step * twist * (1.2 - star.depth);
      if (star.depth > 1) { star.depth = Math.random() * 0.08; star.angle = Math.random() * TAU; star.hue = Math.random() * 360; continue; }
      const now = star.depth * star.depth * reach, band = sound.bands[Math.floor(star.hue / 360 * sound.bands.length)] ?? 0;
      pen.lineWidth = 0.5 + star.depth * size / 90 * (1 + band);
      pen.strokeStyle = `hsla(${(this.hue + star.hue) % 360}, 100%, ${55 + 25 * band}%, ${0.3 + 0.7 * star.depth})`;
      pen.beginPath();
      pen.moveTo(Math.cos(from) * before, Math.sin(from) * before);
      pen.lineTo(Math.cos(star.angle) * now, Math.sin(star.angle) * now);
      pen.stroke();
    }
    pen.restore();
  }

  // Spiral arms of glowing beads swinging round, their trails sucked into the middle.
  private vortex({ width, height, size, sound, kick, pulse, pace }: Frame) {
    this.feedback(width, height, 0.955 - 0.05 * pulse, -0.05 * this.turning * pace, 0.9, 20 * pace);
    const { pen } = this, arms = Math.max(3, Math.round(this.slices / 2)), beads = 36, bands = sound.bands;
    const curl = (3 + 6 * kick) * this.turning;
    pen.save();
    pen.translate(width / 2 + this.centre.x, height / 2 + this.centre.y);
    pen.globalCompositeOperation = 'lighter';
    for (let arm = 0; arm < arms; arm++) {
      for (let i = 1; i <= beads; i++) {
        const f = i / beads, level = bands[Math.floor(f * (bands.length - 1))] ?? 0;
        const angle = this.spin * 1.5 + arm * TAU / arms + f * curl;
        const r = f * size * 0.6 * (1 + 0.8 * level) * (1 + 0.5 * pulse);
        pen.fillStyle = `hsla(${(this.hue + f * 300 + arm * 40) % 360}, 100%, 60%, 0.85)`;
        pen.beginPath();
        pen.arc(Math.cos(angle) * r, Math.sin(angle) * r, (0.6 + f * size / 50) * (0.6 + 1.2 * level), 0, TAU);
        pen.fill();
      }
    }
    pen.restore();
  }

  // Bars mirrored up and down from a middle line, the bass in the middle and the treble at both edges, the whole
  // set swaying and bouncing, throwing sparks from the tallest on every beat.
  private rainbowBars({ width, height, sound, step, hit, pulse }: Frame) {
    const { pen, bars } = this;
    bars.update(sound.bands, step);
    this.fade(width, height, 0.35);
    const count = bars.bars.length, across = width * 1.15, each = across / (count * 2), gap = Math.max(1, width / 320);
    const half = height * 0.48, block = Math.max(2, height / 60), sway = Math.sin(this.spin * 0.7) * 0.3, bounce = 1 + 0.3 * pulse;
    const tall = (level: number) => Math.min(1, Math.pow(level, 1.4) * 1.1) * half;
    if (hit) {
      for (let band = 0; band < count && this.sparks.length < MAX_SPARKS; band++) {
        if (bars.bars[band] < 0.45) continue;
        for (const side of [-1, 1]) for (const up of [-1, 1]) this.sparks.push({
          x: side * (band + 0.5) * each, y: up * tall(bars.bars[band]),
          vx: side * (40 + Math.random() * 160), vy: up * (150 + Math.random() * 350), hue: (this.hue + band * 360 / count) % 360, life: 1,
        });
      }
    }
    pen.save();
    pen.translate(width / 2 + this.centre.x * 0.5, height / 2);
    pen.rotate(sway);
    pen.scale(bounce, bounce);
    for (let band = 0; band < count; band++) {
      const hue = (this.hue + band * 360 / count) % 360, w = each - gap * 2, up = tall(bars.bars[band]);
      pen.fillStyle = `hsl(${hue}, 100%, 55%)`;
      for (const side of [-1, 1]) {
        const x = side > 0 ? band * each + gap : -(band + 1) * each + gap;
        for (let y = 0; y < up; y += block + gap) { pen.fillRect(x, -y - block, w, block); pen.fillRect(x, y, w, block); }
        if (bars.peaks[band] > 0.02) {
          const peak = tall(bars.peaks[band]);
          pen.fillStyle = `hsl(${(hue + 180) % 360}, 100%, 85%)`;
          pen.fillRect(x, -peak - block * 1.5, w, Math.max(2, block / 2));
          pen.fillRect(x, peak + block, w, Math.max(2, block / 2));
          pen.fillStyle = `hsl(${hue}, 100%, 55%)`;
        }
      }
    }
    pen.globalCompositeOperation = 'lighter';
    this.sparks = this.sparks.filter(spark => {
      spark.vy -= Math.sign(spark.y) * 260 * step;
      spark.x += spark.vx * step;
      spark.y += spark.vy * step;
      spark.life -= step * 0.9;
      if (spark.life <= 0) return false;
      pen.fillStyle = `hsla(${spark.hue}, 100%, 65%, ${spark.life})`;
      pen.fillRect(spark.x - 2, spark.y - 2, 4, 4);
      return true;
    });
    pen.restore();
  }

  // The wave as a ring that breathes with the bass, crossed by the wave as a line that spins, both flung outward
  // into a trail of turning colour.
  private liquidScope({ width, height, size, sound, kick, pulse, pace }: Frame) {
    this.feedback(width, height, 1.04 + 0.05 * kick * pace + 0.2 * pulse, (0.03 + 0.1 * pulse) * this.turning * pace, 0.86, 16 * pace);
    const { pen } = this, wave = sound.wave;
    let start = 0;
    const span = Math.min(wave.length >> 1, 512);
    for (let i = 1; i < span; i++) if (wave[i - 1] <= 0 && wave[i] > 0) { start = i; break; }
    const at = (i: number) => Math.max(-1, Math.min(1, wave[start + i] ?? 0));
    pen.save();
    pen.translate(width / 2 + this.centre.x, height / 2 + this.centre.y);
    pen.lineJoin = 'round';
    // The ring and the line each in their own colour, drawn over, not added, so where they cross they stay colours.
    const ringHue = (this.hue + 180) % 360, ring = size * (0.1 + 0.32 * kick + 0.15 * pulse);
    pen.lineWidth = Math.max(2, width / 170);
    pen.strokeStyle = `hsl(${ringHue}, 100%, 60%)`;
    pen.shadowColor = `hsl(${ringHue}, 100%, 55%)`;
    pen.shadowBlur = width / 40;
    pen.beginPath();
    for (let i = 0; i <= span; i++) {
      const angle = i / span * TAU + this.spin, r = ring * (1 + 1.4 * at(i % span));
      if (i === 0) pen.moveTo(Math.cos(angle) * r, Math.sin(angle) * r); else pen.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    pen.stroke();
    pen.rotate(-this.spin * 0.5);
    pen.lineWidth = Math.max(2, width / 120);
    pen.strokeStyle = `hsl(${this.hue}, 100%, 58%)`;
    pen.shadowColor = `hsl(${this.hue}, 100%, 55%)`;
    pen.beginPath();
    const long = Math.hypot(width, height);
    for (let i = 0; i < span; i++) {
      const x = (i / (span - 1) - 0.5) * long, y = at(i) * size * 0.5 * (1 + 0.5 * kick);
      if (i === 0) pen.moveTo(x, y); else pen.lineTo(x, y);
    }
    pen.stroke();
    pen.restore();
  }
}

interface Frame {
  width: number; height: number; size: number; bass: number; mid: number; treble: number; sound: Sound;
  pulse: number; kick: number; step: number; hit: boolean; pace: number;
}
