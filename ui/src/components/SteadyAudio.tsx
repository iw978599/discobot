import { useState } from 'react';
import Toggle from './Toggle';
import { setSteadyAudio, steadyAudio } from '../services/audioLatency';
import './SteadyAudio.css';

interface SteadyAudioProps {
  // Whether the audio already playing was started steady, or null before it has started.
  inUse: () => boolean | null;
}

// Steadier audio (`services/audioLatency.ts`): a larger buffer, at the cost of hearing a key a
// little later. This browser's, never saved with a project. The buffer is fixed when the page makes
// its audio context, which it has done by the time the mixer shows, so a change waits for the page
// to be opened again, and says so.
export default function SteadyAudio({ inUse }: SteadyAudioProps) {
  const [on, setOn] = useState(steadyAudio);
  const [waiting, setWaiting] = useState(false);
  const change = (next: boolean) => {
    setSteadyAudio(next);
    setOn(next);
    const started = inUse();
    setWaiting(started !== null && started !== next);
  };
  return (
    <div className="steady-audio">
      <Toggle
        label="Mixer steadier audio"
        checked={on}
        onChange={change}
        title="A larger audio buffer: fewer dropouts on a busy computer, and a key is heard a little later. This browser's, not the project's"
      >
        Steadier
      </Toggle>
      {waiting && (
        <span className="steady-audio-note" role="status">
          Used once the page is opened again.
          {' '}
          <button type="button" className="rack-btn" aria-label="Mixer reload to apply" onClick={() => window.location.reload()}>Reload</button>
        </span>
      )}
    </div>
  );
}
