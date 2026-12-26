import { useSyncExternalStore } from 'react';
import { RANDOM_KEYS, RANDOM_SCALES, type RandomChoice } from '../services/randomize';
import { scaleLock } from '../services/scaleLock';

// The key and scale of a live session, on its line at the top of the rack: everyone's, whoever
// changes it. Whether the keys are held to it is each person's own (the scale lock).
export default function JamKey() {
  const choice = useSyncExternalStore(scaleLock.subscribe, scaleLock.get);
  return (
    <span className="live-key" role="group" aria-label="Key for everyone in the session">
      <label>
        Key
        <select aria-label="Session key" title="The key everyone in this session plays in. Anyone can change it, and it changes for everyone" value={choice.key} onChange={event => scaleLock.choose({ key: event.target.value as RandomChoice['key'] })}>
          {RANDOM_KEYS.map(key => <option key={key} value={key}>{key}</option>)}
        </select>
      </label>
      <label>
        Scale
        <select aria-label="Session scale" title="The scale everyone in this session plays in. Anyone can change it, and it changes for everyone" value={choice.scale} onChange={event => scaleLock.choose({ scale: event.target.value as RandomChoice['scale'] })}>
          {Object.entries(RANDOM_SCALES).map(([id, scale]) => <option key={id} value={id}>{scale.name}</option>)}
        </select>
      </label>
      <button
        className={`rack-btn ${choice.locked ? 'on' : ''}`}
        aria-pressed={choice.locked}
        onClick={() => scaleLock.setLocked(!choice.locked)}
        title="What you play sounds as the nearest note in this key. This is your own choice, and is the same as Lock beside a lane's scale"
      >
        Keep me in key
      </button>
    </span>
  );
}
