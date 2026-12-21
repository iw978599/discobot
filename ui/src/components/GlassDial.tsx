import { DIAL_TRAVEL, litArc } from '../services/glassDial';

// A knob in the Glass look: a ring of dark glass that fills with light, round a painted cap.
export default function GlassDial({ at, home = 0, className }: { at: number; home?: number; className: string }) {
  const whole = `${DIAL_TRAVEL} ${360 - DIAL_TRAVEL}`;
  return (
    <svg viewBox="0 0 48 48" className={`${className} glass-dial`} aria-hidden="true">
      <g transform="rotate(135 24 24)">
        <circle className="dial-ring" cx="24" cy="24" r="20" pathLength={360} strokeDasharray={whole} />
        <circle className="dial-unlit" cx="24" cy="24" r="20" pathLength={360} strokeDasharray={whole} />
        <circle className="dial-lit" cx="24" cy="24" r="20" pathLength={360} strokeDasharray={litArc(at, home)} />
      </g>
      <circle className="dial-cap" cx="24" cy="24" r="14" />
      <path className="dial-pointer" d="M24 18V11.5" transform={`rotate(${(at * DIAL_TRAVEL - DIAL_TRAVEL / 2).toFixed(2)} 24 24)`} />
    </svg>
  );
}
