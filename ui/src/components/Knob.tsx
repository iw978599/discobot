/**
 * Reusable Knob component for synthesizer controls
 * Based on DrumKnob but more generic and flexible
 */

import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useKnobInteraction } from './useKnobInteraction';
import KnobSheet from './KnobSheet';
import { AUTOMATED_HINT, AutomatedParams, AutomationPlayback } from './automatedParams';
import { useAutomatedValue } from '../hooks/useAutomatedValue';
import { describeValue } from '../services/automation';
import GlassDial from './GlassDial';
import { dialHome } from '../services/glassDial';
import { useGlass } from '../hooks/useLook';
import './Knob.css';

interface KnobProps {
  label: string;
  value: number;
  // Where a middle click puts the knob back to.
  defaultValue?: number;
  min?: number;
  max?: number;
  step?: number;
  displayValue?: string;
  onChange: (value: number) => void;
  size?: 'small' | 'medium' | 'large';
  color?: string;
  disabled?: boolean;
  tooltip?: string;
  parseInputValue?: (input: string) => number | null;
  ariaLabel?: string;
  // Which of a lane's parameters this is, by its name in `LANE_PARAMS`, where it is one that can be automated.
  param?: string;
}

export default function Knob({
  label,
  value,
  defaultValue,
  min = 0,
  max = 1,
  step = 0.01,
  displayValue,
  onChange,
  size = 'medium',
  color = '#f59e0b',
  disabled = false,
  tooltip,
  parseInputValue,
  ariaLabel = label,
  param,
}: KnobProps) {
  const glass = useGlass();
  const automated = useContext(AutomatedParams).has(param ?? '');
  // While the song plays, an automated knob shows the value its step plays; nothing is set.
  const view = useContext(AutomationPlayback);
  const playing = useAutomatedValue(view, automated ? param : undefined);
  const [localVal, setLocalVal] = useState(value);
  const [isEditing, setIsEditing] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  // Set while the large slider is open: the page it is put on.
  const [sheetHost, setSheetHost] = useState<HTMLElement | null>(null);
  const openSheet = () => setSheetHost(rootRef.current?.closest<HTMLElement>('.rack-page') ?? document.body);

  const computedDisplay = playing !== null && param ? (view?.describe ?? describeValue)(param, playing) : displayValue ?? localVal.toFixed(step >= 1 ? 0 : step >= 0.1 ? 1 : 2);

  useEffect(() => {
    setLocalVal(value);
    if (!isEditing) setInputValue(displayValue ?? value.toFixed(step >= 1 ? 0 : step >= 0.1 ? 1 : 2));
  }, [value, displayValue, step, isEditing]);

  const shown = playing === null ? localVal : Math.max(min, Math.min(max, playing));
  const pct = (shown - min) / (max - min);

  const { normalize, ...interaction } = useKnobInteraction(localVal, min, max, step, (next) => {
    setLocalVal(next);
    onChange(next);
  }, disabled, openSheet, defaultValue);

  const svgDeg = -240 + pct * 300;

  const sizes = {
    small: { svg: 36, outer: 16, inner: 12, line: 10, dot: 2 },
    medium: { svg: 50, outer: 20, inner: 16, line: 14, dot: 2.5 },
    large: { svg: 64, outer: 26, inner: 21, line: 18, dot: 3 },
  };

  const s = sizes[size];
  const center = s.svg / 2;

  const commitInput = useCallback(() => {
    if (!isEditing) return;
    if (disabled) {
      setIsEditing(false);
      return;
    }
    const parsed = parseInputValue
      ? parseInputValue(inputValue)
      : Number.parseFloat(inputValue.replace(/[^0-9+-.]/g, ''));
    if (Number.isFinite(parsed)) {
      const newVal = Math.max(min, Math.min(max, parsed as number));
      const stepped = normalize(newVal);
      setLocalVal(stepped);
      onChange(stepped);
    }
    setIsEditing(false);
  }, [disabled, isEditing, inputValue, parseInputValue, min, max, step, onChange]);

  return (
    <div ref={rootRef} className={`knob knob-${size} ${disabled ? 'knob-disabled' : ''}${automated ? ' knob-automated' : ''}`}>
      {automated && <span className="knob-auto-mark" title={AUTOMATED_HINT} aria-hidden="true" />}
      <div
        className="knob-rotary"
        {...interaction}
        role="slider"
        aria-orientation="vertical"
        tabIndex={disabled ? -1 : 0}
        aria-label={ariaLabel}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={shown}
        aria-valuetext={automated ? `${computedDisplay}, automated in the pattern` : computedDisplay}
        aria-disabled={disabled}
        style={{ touchAction: 'none' }}
      >
        {glass ? <GlassDial at={pct} home={dialHome(min, max)} className="knob-svg" /> : <svg viewBox={`0 0 ${s.svg} ${s.svg}`} className="knob-svg">
          <circle
            cx={center}
            cy={center}
            r={s.outer}
            fill="#2a2a2a"
            stroke="#4a4a4a"
            strokeWidth="2"
          />
          <circle
            cx={center}
            cy={center}
            r={s.inner}
            fill="#1a1a1a"
            stroke="#3a3a3a"
            strokeWidth="1"
          />
          <line
            x1={center}
            y1={center}
            x2={center + s.line * Math.cos((svgDeg * Math.PI) / 180)}
            y2={center + s.line * Math.sin((svgDeg * Math.PI) / 180)}
            stroke={disabled ? '#666' : color}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <circle
            cx={center + (s.line - 2) * Math.cos((svgDeg * Math.PI) / 180)}
            cy={center + (s.line - 2) * Math.sin((svgDeg * Math.PI) / 180)}
            r={s.dot}
            fill={disabled ? '#666' : color}
          />
        </svg>}
      </div>

      <span className="knob-label" title={tooltip}>{label}</span>
      <input
        className="knob-value-input"
        aria-label={`${ariaLabel} value`}
        value={isEditing ? inputValue : computedDisplay}
        onFocus={() => {
          setIsEditing(true);
          setInputValue(computedDisplay);
        }}
        onChange={(e) => setInputValue(e.target.value)}
        onBlur={commitInput}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            setIsEditing(false);
            setInputValue(computedDisplay);
          }
        }}
        disabled={disabled}
      />
      {sheetHost && (
        <KnobSheet
          host={sheetHost}
          name={ariaLabel}
          hint={automated ? [tooltip, AUTOMATED_HINT].filter(Boolean).join(' ') : tooltip}
          value={localVal}
          min={min}
          max={max}
          step={step}
          display={computedDisplay}
          normalize={normalize}
          onChange={(next) => { setLocalVal(next); onChange(next); }}
          onClose={() => setSheetHost(null)}
        />
      )}
    </div>
  );
}
