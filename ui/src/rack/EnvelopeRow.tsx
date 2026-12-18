import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { SongEnvelope, SongPoint } from '../services/songAutomation';
import { MAX_POINTS, parseTarget, valueAtUnit } from '../services/songAutomation';
import { describeRange, toUnit } from '../services/automation';

// One envelope of the song's automation (services/songAutomation.ts), drawn on the timeline as a row as wide as
// the song: a line through points. A click on the row adds a point where it is, a point is dragged to move it
// (one undo step when it is let go), and with the keyboard the arrows move the focused point (Left and Right by a
// sixteenth, Up and Down by a fiftieth of the range) and Delete takes it out. Its tick is a 32nd note of the song.

// A sixteenth is two ticks, which is what the song's automation is read at.
const SIXTEENTH = 2;
// The row's height and the room above and below its lowest and highest value, in pixels.
const HEIGHT = 64, PAD = 8;
const FINE = 0.02;

interface Held { index: number; x: number; y: number; point: SongPoint; moved: boolean }

export default function EnvelopeRow({ envelope, label, px, width, barText, onChange, onRemove }: {
  envelope: SongEnvelope;
  label: string;
  // Pixels a tick takes, and the row's width in pixels.
  px: number;
  width: number;
  // Where a tick is, as "bar 3": for a point's spoken name.
  barText: (tick: number) => string;
  // `run` is a change of the same point by the keyboard, which is one undo step with the ones just before it; `focus` is the tick of the point to put the keyboard on after.
  onChange: (points: SongPoint[], run: boolean, focus?: number) => void;
  onRemove: () => void;
}) {
  const range = parseTarget(envelope.target)?.range;
  const laneRef = useRef<HTMLDivElement>(null);
  const held = useRef<Held | null>(null);
  const [preview, setPreview] = useState<{ index: number; point: SongPoint } | null>(null);
  if (!range) return null;
  const points = preview ? envelope.points.map((point, index) => (index === preview.index ? preview.point : point)) : envelope.points;
  const yOf = (value: number) => PAD + (1 - toUnit(range, value)) * (HEIGHT - 2 * PAD);
  const valueAtY = (y: number) => valueAtUnit(range, 1 - (y - PAD) / (HEIGHT - 2 * PAD));
  const snapped = (x: number) => Math.max(0, Math.round(x / px / SIXTEENTH) * SIXTEENTH);
  const line = points.length === 0 ? '' : [
    `0,${yOf(points[0].value)}`,
    ...[...points].sort((a, b) => a.tick - b.tick).map(point => `${point.tick * px},${yOf(point.value)}`),
    `${Math.max(width, points[points.length - 1].tick * px)},${yOf(points[points.length - 1].value)}`,
  ].join(' ');
  const nameOf = (point: SongPoint) => `${label} point at ${barText(point.tick)}, ${describeRange(range, point.value)}`;

  const add = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (envelope.points.length >= MAX_POINTS) return;
    const box = event.currentTarget.getBoundingClientRect();
    const point = { tick: snapped(event.clientX - box.left), value: valueAtY(event.clientY - box.top) };
    onChange([...envelope.points.filter(entry => entry.tick !== point.tick), point], false);
  };
  const startDrag = (event: ReactPointerEvent<HTMLElement>, index: number) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    held.current = { index, x: event.clientX, y: event.clientY, point: envelope.points[index], moved: false };
  };
  const dragged = (event: ReactPointerEvent<HTMLElement>, state: Held): SongPoint => {
    const box = laneRef.current?.getBoundingClientRect();
    return box ? { tick: snapped(event.clientX - box.left), value: valueAtY(event.clientY - box.top) } : state.point;
  };
  const moveDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const state = held.current;
    if (!state) return;
    if (!state.moved && Math.abs(event.clientX - state.x) < 4 && Math.abs(event.clientY - state.y) < 4) return;
    state.moved = true;
    setPreview({ index: state.index, point: dragged(event, state) });
  };
  const endDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const state = held.current;
    held.current = null;
    setPreview(null);
    if (!state?.moved) return;
    const point = dragged(event, state);
    onChange([...envelope.points.filter((_, index) => index !== state.index && envelope.points[index].tick !== point.tick), point], false);
  };
  const remove = (index: number) => onChange(envelope.points.filter((_, at) => at !== index), false);
  const keyDown = (event: ReactKeyboardEvent<HTMLElement>, index: number) => {
    if (event.ctrlKey || event.metaKey) return;
    const point = envelope.points[index];
    const put = (next: SongPoint) => { event.preventDefault(); onChange([...envelope.points.filter((_, at) => at !== index && envelope.points[at].tick !== next.tick), next], true, next.tick); };
    if (event.key === 'ArrowLeft') put({ ...point, tick: Math.max(0, point.tick - SIXTEENTH) });
    else if (event.key === 'ArrowRight') put({ ...point, tick: point.tick + SIXTEENTH });
    else if (event.key === 'ArrowUp') put({ ...point, value: valueAtUnit(range, toUnit(range, point.value) + FINE) });
    else if (event.key === 'ArrowDown') put({ ...point, value: valueAtUnit(range, toUnit(range, point.value) - FINE) });
    else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); remove(index); }
  };

  return (
    <div className="timeline-row timeline-envelope" role="group" aria-label={`Automation ${label}`}>
      <div className="timeline-head">
        <span className="timeline-envelope-name" title={`${label}, along the song (Song mode only)`}>{label}</span>
        <button className="rack-btn danger" aria-label={`Remove ${label} automation`} title="Take this automation out" onClick={onRemove}>✕</button>
      </div>
      <div ref={laneRef} className="timeline-lane" style={{ height: HEIGHT }} onClick={add} title="Click to add a point. Drag a point to move it; double-click it, or press Delete, to take it out">
        <svg className="timeline-envelope-line" width={width} height={HEIGHT} aria-hidden="true">
          {line && <polyline points={line} fill="none" />}
        </svg>
        {points.map((point, index) => (
          <div
            key={point.tick}
            data-point={`${envelope.id}:${point.tick}`}
            className={`timeline-point ${preview?.index === index ? 'moving' : ''}`}
            style={{ left: point.tick * px, top: yOf(point.value) }}
            role="button"
            tabIndex={0}
            aria-label={nameOf(point)}
            title="Drag to move. Arrow keys move it, Delete takes it out"
            onPointerDown={(event) => startDrag(event, index)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={() => { held.current = null; setPreview(null); }}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => { event.stopPropagation(); remove(index); }}
            onKeyDown={(event) => keyDown(event, index)}
          />
        ))}
      </div>
    </div>
  );
}
