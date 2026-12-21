import { useState } from 'react';
import type { SynthParameters } from '../types';
import { saveSample } from '../services/sampleStore';
import { MAX_SPEECH_TEXT, SPEECH_SPEED, speakWords, type SpeechVoice } from '../services/speech';
import SectionName from './SectionName';
import Knob from './Knob';

type Sample = NonNullable<SynthParameters['sample']>;

// The words a vocoder lane says: typed here and made into a sample, or any recording already in this browser.
// The words, the voice and the speed are what the next recording is made with; the lane keeps only the recording.
export default function VocoderBox({ sample, samples, missing, onChange, onSaved }: {
  sample: Sample;
  samples: Array<{ id: string; name: string }> | null;
  missing: boolean;
  onChange: (updates: Partial<Sample>) => void;
  onSaved: () => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [voice, setVoice] = useState<SpeechVoice>('us');
  const [speed, setSpeed] = useState(SPEECH_SPEED.usual);
  const [state, setState] = useState<{ busy?: boolean; say?: string }>({});
  const speak = async () => {
    if (state.busy) return;
    setState({ busy: true, say: 'Making the voice…' });
    try {
      const { file, left } = await speakWords(text, { voice, speed });
      const stored = await saveSample(file);
      await onSaved();
      onChange({ id: stored.id, wave: '' });
      setState({ say: left ? `Ready, but ${left} ${left === 1 ? 'word' : 'words'} did not fit: a lane can say ten seconds.` : 'Ready. Play some notes to hear it.' });
    } catch (error) {
      setState({ say: error instanceof Error ? error.message : 'The words could not be spoken.' });
    }
  };
  const note = state.say ?? (missing ? 'This lane’s words are not on this device, so it plays its oscillators. Type them again to make them here.'
    : sample.id ? '' : 'Type some words and press Speak. Until then the lane plays its oscillators.');
  return (
    <div className="synth-column vocoder-box" data-tab="osc">
      <SectionName name="WORDS" />
      <form className="synth-column-controls" onSubmit={(event) => { event.preventDefault(); void speak(); }}>
        <div className="synth-waveform-selector vocoder-text">
          <label htmlFor="vocoder-words">SAY</label>
          <input id="vocoder-words" type="text" className="preset-name-input" aria-label="Words to say" placeholder="Type words to say" maxLength={MAX_SPEECH_TEXT} autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} />
        </div>
        <div className="synth-waveform-selector">
          <label>VOICE</label>
          <select className="synth-select" aria-label="Voice" value={voice} onChange={(event) => setVoice(event.target.value as SpeechVoice)}>
            <option value="us">American</option>
            <option value="gb">British</option>
          </select>
        </div>
        <Knob
          label="Speed"
          ariaLabel="Voice speed"
          value={speed}
          defaultValue={SPEECH_SPEED.usual}
          min={SPEECH_SPEED.min}
          max={SPEECH_SPEED.max}
          step={5}
          onChange={setSpeed}
          tooltip="How fast the words are said, in words a minute. It is used the next time you press Speak"
        />
        <button type="submit" className="rack-btn go vocoder-speak" disabled={!text.trim() || state.busy} title="Make these words into a recording for this lane to sing">Speak</button>
        <div className="synth-waveform-selector">
          <label>EACH NOTE</label>
          <select className="synth-select" aria-label="What each note says" title="Whether a note says all the words, says the next one, or lets the words go on under it" value={sample.vocode ?? 'phrase'} onChange={(event) => onChange({ vocode: event.target.value as Sample['vocode'] })}>
            <option value="phrase">Says it all</option>
            <option value="word">Says the next word</option>
            <option value="run">Carries on</option>
          </select>
        </div>
        <div className="synth-waveform-selector">
          <label>RECORDING</label>
          <select className="synth-select synth-sample-select" aria-label="Recording for the words" title="Words made before, or any sample in this browser" value={sample.id ?? ''} onChange={(event) => { onChange({ id: event.target.value, wave: '' }); setState({}); }}>
            <option value="">None</option>
            {(samples ?? []).map(entry => <option key={entry.id} value={entry.id}>{entry.name.replace(/\.wav$/i, '')}</option>)}
            {sample.id && !(samples ?? []).some(entry => entry.id === sample.id) && <option value={sample.id}>{missing ? 'Not on this device' : '…'}</option>}
          </select>
        </div>
      </form>
      <p className="synth-sample-note vocoder-note" role="status">{note}</p>
    </div>
  );
}
