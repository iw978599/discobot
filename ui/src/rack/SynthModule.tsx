import { useEffect, useMemo, useRef, useState } from 'react';
import { laneEnvelopeKeys, laneEnvelopeValues } from '../services/songAutomation';
import { BAR_CHOICES, barSteps, laneBars } from '../services/patternLength';
import CopyToScene from './CopyToScene';
import SharePart from './SharePart';
import PlayWith from './PlayWith';
import CopyBar from './CopyBar';
import TransposeTool from './TransposeTool';
import RandomizeTool from './RandomizeTool';
import type { Studio } from '../studio/useStudio';
import { SynthModelParams } from '../types';
import { createDefaultSynthModelParams, getSynthModelDefinition } from '../synthModels';
import { createDefaultSynthParameters } from '@discobot/engine';
import Knob from '../components/Knob';
import SynthControls, { type SynthTab } from '../components/SynthControls';
import KeyboardPanel from '../components/KeyboardPanel';
import StepRow from './StepRow';
import AutomationRow from './AutomationRow';
import { useHandedTo } from '../hooks/useHandedTo';
import { AutomatedParams, AutomationPlayback } from '../components/automatedParams';
import { automatedKeys } from '../services/automation';
import { usePlayhead } from '../hooks/usePlayhead';
import { tracked } from '../studio/tracked';
import Scope from '../components/Scope';
import UnitHelp, { UNIT_HELP } from './UnitHelp';
import { laneName, laneSound } from '../services/lanes';
import Toggle from '../components/Toggle';
import UnitFold, { useFolded } from './UnitFold';
import { laneUnit } from '../services/rackView';
import LaneLock, { usePartLock, useOutOfReach } from './LaneLock';
import { lanePart } from '../services/lockedParts';

// What of a lane is out of reach while someone else has it locked: all but its name, keys and tabs.
const LOCKED = '.rack-ms, .step-row, .rack-knobs, .auto-row, .synth-header-tools, .synth-header, .synth-arp-panel, .synth-columns, .step-tools, .piano-roll';

// Where a middle click puts a lane's knobs back to.
const SOUND_DEFAULTS = createDefaultSynthParameters();
const MACRO_DEFAULTS = createDefaultSynthModelParams();

const AMBER = '#ffb000';

const percent = (input: string): number | null => {
  const value = Number.parseFloat(input.replace(/[^0-9+-.]/g, ''));
  return Number.isFinite(value) ? value / 100 : null;
};
const cutoff = (input: string): number | null => {
  const value = Number.parseFloat(input.replace(/[^0-9+-.]/g, ''));
  if (!Number.isFinite(value)) return null;
  return /k/i.test(input) ? value * 1000 : value;
};

const milliseconds = (input: string): number | null => {
  const value = Number.parseFloat(input.replace(/[^0-9+-.]/g, ''));
  return Number.isFinite(value) ? value / 1000 : null;
};

interface SynthModuleProps {
  studio: Studio;
  synthId: number;
  // This lane, or nothing if it has not been added. It is handed in, not looked up in
  // `studio.synths`: that list is new whenever any lane changes, and reading it would render
  // every lane for an edit to one.
  synth: Studio['synths'][number] | undefined;
  // Opens Help at a section. The same function on every render, or the lane would render for it.
  onHelp?: (section: string) => void;
}

// One rack unit per synth lane: name plate, mute and solo, the pattern, and the few knobs
// you reach for most. The selected lane also opens its full editor underneath.
// How late a step can start, as a fraction of a step.
const TIMINGS: Array<[number, string]> = [[0, 'On the step'], [0.25, '¼ step late'], [1 / 3, '⅓ step late'], [0.5, '½ step late'], [2 / 3, '⅔ step late'], [0.75, '¾ step late']];
// How far apart a chord's notes start, as a share of a step.
const STRUMS: Array<[number, string]> = [[0, 'Off'], [1 / 16, '1/16 step'], [1 / 8, '1/8 step'], [1 / 4, '1/4 step'], [1 / 2, '1/2 step']];

function SynthModule({ studio, synthId, synth, onHelp }: SynthModuleProps) {
  const [tab, setTab] = useState<SynthTab>('notes');
  const folded = useFolded(laneUnit(synthId));
  const selected = studio.selectedSynthId === synthId;
  const sectionRef = useRef<HTMLElement>(null);
  const lock = usePartLock(lanePart(synthId)), lockedOut = Boolean(lock?.by && !lock.mine);
  useOutOfReach(sectionRef, lockedOut, LOCKED);
  const selectedStep = synth?.selectedStep ?? null;
  const stepCount = synth?.pattern?.steps.length ?? 0;
  const selectStep = studio.handleStepSelect;
  // A pattern longer than one bar is shown a bar at a time.
  // How long a bar is comes from the open scene's time signature.
  const signature = studio.signature, barLength = barSteps(signature);
  // The open scene, for its name and colour where it has a sound of its own for this lane.
  const openScene = studio.scenes.find(scene => scene.id === studio.currentSceneId);
  const bars = laneBars(stepCount, synth?.pattern?.bars, signature);
  const perBar = stepCount / bars || barLength;
  const [viewBar, setViewBar] = useState(0);
  // While playing, the view follows the playhead until a bar or a step is picked by hand.
  const [follow, setFollow] = useState(true);
  useEffect(() => {
    if (selectedStep === null) return;
    setViewBar(Math.floor(selectedStep / perBar));
    setFollow(false);
  }, [selectedStep, perBar]);
  const barAtPlayhead = usePlayhead(synthId, step => Math.max(0, Math.floor(step / perBar)));
  const playingBar = synth?.isPlaying ? barAtPlayhead : null;
  const shownBar = Math.min(bars - 1, follow && playingBar !== null ? playingBar : viewBar);
  const firstStep = shownBar * perBar;
  // The step the step controls act on. With nothing selected they are hidden, but still laid out.
  const toolStep = Math.min(selectedStep ?? 0, Math.max(0, stepCount - 1));
  // The lane's automated parameters, for its knobs to mark themselves by.
  const automation = synth?.pattern?.automation;
  // In Song mode the song's envelopes for this lane (stage 6) count too, and win over the pattern's.
  const songAutomation = studio.playMode === 'song' ? studio.songAutomation : undefined;
  const envelopeKeys = useMemo(() => laneEnvelopeKeys(songAutomation, synthId), [songAutomation, synthId]);
  const automated = useMemo(() => new Set([...automatedKeys(automation), ...envelopeKeys]), [automation, envelopeKeys]);
  // What its automated knobs follow while it plays: the step heard (the playhead) and the pattern's automation.
  const ramps = synth?.pattern?.automationRamps, isPlaying = Boolean(synth?.isPlaying);
  const automationView = useMemo(() => ({
    lane: synthId, automation, ramps, perBar, playing: isPlaying,
    ...(envelopeKeys.length ? { envelopes: { keys: new Set(envelopeKeys), at: (tick: number) => laneEnvelopeValues(songAutomation, synthId, tick) } } : {}),
  }), [synthId, automation, ramps, perBar, isPlaying, envelopeKeys, songAutomation]);
  // A lane handed to a guest says so where its model's name is: it is heard through the guest.
  const handedTo = useHandedTo(`synth:${synthId}`);

  // With a step selected on the open lane, the left and right arrow keys walk along the row.
  useEffect(() => {
    if (!selected || selectedStep === null || stepCount === 0) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      // Knobs, sliders, menus, text fields and the piano roll use the arrow keys themselves.
      if (target?.closest('input, select, textarea, [role="slider"], [role="menu"], [role="tablist"], [aria-modal="true"], .piano-roll')) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      const next = (selectedStep + (event.key === 'ArrowRight' ? 1 : stepCount - 1)) % stepCount;
      selectStep(synthId, next);
      // Keep keyboard focus on the selected cell if it was on the row, so Enter still acts on what is highlighted.
      const cells = sectionRef.current?.querySelectorAll<HTMLElement>('.step-cell');
      if (cells && target?.classList.contains('step-cell')) requestAnimationFrame(() => sectionRef.current?.querySelectorAll<HTMLElement>('.step-cell')[next % perBar]?.focus());
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected, selectedStep, stepCount, synthId, selectStep, perBar]);

  if (!synth) {
    return (
      <section className="rack-unit empty" aria-label={`Synth ${synthId}`} data-unit={`synth-${synthId}`}>
        <button
          className="rack-btn"
          onClick={() => { void studio.ensureSynthExists(synthId).then(created => { if (created) studio.setSelectedSynthId(synthId); }); }}
        >
          Synth {synthId} +
        </button>
        <span className="rack-hint">Empty slot. Add another voice to the arrangement.</span>
      </section>
    );
  }

  const params = synth.synthParams;
  const model = getSynthModelDefinition(synth.synthModelId);
  const change = studio.handleParameterChange;

  return (
    <section ref={sectionRef} className={`rack-unit synth-module ${selected ? 'selected' : ''}`} aria-label={`Synth ${synthId} module`} data-unit={`synth-${synthId}`} data-folded={folded ? 'true' : undefined} data-locked={lockedOut ? 'true' : undefined}>
      <LaneLock part={lanePart(synthId)} about={`Synth ${synthId}`} lock={lock} />
      <AutomatedParams.Provider value={automated}>
      <AutomationPlayback.Provider value={automationView}>
      <div className="rack-row">
        <div className="rack-plate-box">
          <button
            className="rack-plate"
            aria-label={laneName(synthId, synth.name)}
            aria-pressed={selected}
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            onClick={() => studio.setSelectedSynthId(synthId)}
            onKeyDown={(event) => {
              // Alt and an arrow move the lane up or down the rack; only where it is shown changes.
              if (!event.altKey || event.ctrlKey || event.metaKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
              event.preventDefault();
              const plate = event.currentTarget;
              studio.handleLaneStep(synthId, event.key === 'ArrowUp' ? -1 : 1);
              requestAnimationFrame(() => plate.focus({ preventScroll: false }));
            }}
            title={`${selected ? 'This lane is open for editing' : 'Open this lane for editing'}. Alt and an arrow key move it up or down the rack`}
          >
            <b>{laneName(synthId, synth.name)}</b>
            <span
              data-handed={handedTo ? 'true' : undefined} data-scene-sound={synth.shared && !handedTo ? 'true' : undefined} data-color={synth.shared ? openScene?.color : undefined}
              title={handedTo ? `Sent to the guest ${handedTo}, and heard through it` : synth.shared ? `The sound of this lane in ${openScene?.name ?? 'this scene'} only` : undefined}
            >{handedTo ? `→ ${handedTo}` : laneSound(synth.synthModelId, model.name, synth.preset)}</span>
          </button>
          {onHelp && <UnitHelp about={`Synth ${synthId}`} section={UNIT_HELP.synth} onHelp={onHelp} />}
          <UnitFold unit={laneUnit(synthId)} about={`Synth ${synthId}`} />
        </div>
        <div className="rack-ms">
          <button
            className={synth.muted ? 'on' : ''}
            aria-label={`Mute Synth ${synthId}`}
            aria-pressed={synth.muted}
            onClick={() => { void studio.handleSynthMixChange(synthId, { muted: !synth.muted }); }}
          >
            M
          </button>
          <button
            className={synth.solo ? 'on' : ''}
            aria-label={`Solo Synth ${synthId}`}
            aria-pressed={synth.solo}
            onClick={() => { void studio.handleSynthMixChange(synthId, { solo: !synth.solo }); }}
          >
            S
          </button>
        </div>
        {!folded && synth.pattern && (
          <StepRow
            pattern={synth.pattern}
            isPlaying={synth.isPlaying}
            lane={synthId}
            selectedStep={synth.selectedStep}
            firstStep={firstStep}
            visibleSteps={perBar}
            signature={signature}
            arrowsWalk={selected && synth.selectedStep !== null}
            onStepClick={(step) => {
              studio.setSelectedSynthId(synthId);
              void studio.handleStepChange(synthId, step);
            }}
          />
        )}
        {!folded && params && (
          <div className="rack-knobs">
            {model.macros.length > 0 ? (
              <div className="synth-model-macro-grid" title={model.subtitle}>
                {model.macros.map((macro) => (
                  <Knob
                    key={macro.key}
                    size="small"
                    label={macro.label === 'Resonance' ? 'Reso' : macro.label}
                    tooltip={macro.label}
                    ariaLabel={`Synth ${synthId} ${macro.label.toLowerCase()}`}
                    value={synth.synthModelParams[macro.key]}
                    defaultValue={MACRO_DEFAULTS[macro.key]}
                    displayValue={`${Math.round(synth.synthModelParams[macro.key] * 100)}%`}
                    parseInputValue={percent}
                    onChange={(value) => { void studio.handleSynthModelChange(synthId, synth.synthModelId, { [macro.key]: value } as Partial<SynthModelParams>); }}
                    color={AMBER}
                  />
                ))}
              </div>
            ) : (
              <>
                <Knob
                  size="small"
                  label="Cutoff"
                  param="cutoff"
                  ariaLabel={`Synth ${synthId} cutoff`}
                  value={params.filter.frequency}
                  defaultValue={SOUND_DEFAULTS.filter.frequency}
                  min={20}
                  max={20000}
                  step={10}
                  displayValue={params.filter.frequency >= 1000 ? `${(params.filter.frequency / 1000).toFixed(1)}k` : `${params.filter.frequency}`}
                  parseInputValue={cutoff}
                  onChange={(value) => { void change(synthId, { filter: { ...params.filter, frequency: value } }); }}
                  color={AMBER}
                />
                <Knob
                  size="small"
                  label="Reso"
                  tooltip="Resonance"
                  param="resonance"
                  ariaLabel={`Synth ${synthId} resonance`}
                  value={params.filter.q}
                  defaultValue={SOUND_DEFAULTS.filter.q}
                  min={0.1}
                  max={20}
                  step={0.1}
                  onChange={(value) => { void change(synthId, { filter: { ...params.filter, q: value } }); }}
                  color={AMBER}
                />
                <Knob
                  size="small"
                  label="Env"
                  param="filterEnv"
                  ariaLabel={`Synth ${synthId} filter envelope`}
                  value={params.filter.envAmount ?? 0}
                  defaultValue={SOUND_DEFAULTS.filter.envAmount ?? 0}
                  min={-1}
                  max={1}
                  displayValue={`${Math.round((params.filter.envAmount ?? 0) * 100)}%`}
                  parseInputValue={percent}
                  onChange={(value) => { void change(synthId, { filter: { ...params.filter, envAmount: value } }); }}
                  color={AMBER}
                />
                <Knob
                  size="small"
                  label="Decay"
                  param="decay"
                  ariaLabel={`Synth ${synthId} decay`}
                  value={params.envelope.decay}
                  defaultValue={SOUND_DEFAULTS.envelope.decay}
                  min={0}
                  max={2}
                  displayValue={`${Math.round(params.envelope.decay * 1000)}ms`}
                  parseInputValue={milliseconds}
                  onChange={(value) => { void change(synthId, { envelope: { ...params.envelope, decay: value } }); }}
                  color={AMBER}
                />
              </>
            )}
            <Knob
              size="small"
              label="Level"
              param="level"
              ariaLabel={`Synth ${synthId} level`}
              value={params.gain}
              defaultValue={SOUND_DEFAULTS.gain}
              min={0}
              max={2}
              displayValue={`${Math.round(params.gain * 100)}%`}
              parseInputValue={percent}
              onChange={(value) => { void change(synthId, { gain: value }); }}
              color="#f1f1ee"
            />
          </div>
        )}
      </div>

      {!folded && selected && params && synth.pattern && (
        <AutomationRow
          synthId={synthId}
          pattern={synth.pattern}
          params={params}
          isPlaying={synth.isPlaying}
          firstStep={firstStep}
          visibleSteps={perBar}
          signature={signature}
          recording={studio.autoRecording}
          onRecordingChange={studio.setAutoRecording}
          onDraw={(key, steps, value) => studio.handleAutomationDraw(synthId, key, steps, value)}
          onClear={(key) => studio.handleAutomationClear(synthId, key)}
          onRamp={(key, on) => studio.handleAutomationRamp(synthId, key, on)}
        />
      )}

      {!folded && selected && params && (
        <SynthControls
          picture={<Scope label={`Synth ${synthId}`} source={() => studio.soundAnalyser(synthId)} />}
          parameters={params}
          onParameterChange={(next) => { void change(synthId, next); }}
          presets={studio.synthPresets}
          onSavePreset={(name) => studio.handleSaveSynthPreset(synthId, name)}
          onLoadPreset={(presetId) => { void studio.handleLoadSynthPreset(synthId, presetId); }}
          onDeletePreset={studio.handleDeleteSynthPreset}
          onImportPreset={(file) => { void studio.handleImportSynthPreset(synthId, file); }}
          onExportPreset={(name) => studio.handleExportSynthPreset(synthId, name)}
          synthModelId={synth.synthModelId}
          onModelChange={(modelId) => { void studio.handleSynthModelChange(synthId, modelId); }}
          tab={tab}
          onTabChange={setTab}
          sampleStoreVersion={studio.sampleStoreVersion}
          onSampleError={studio.setStorageError}
          onRemove={synthId !== 1 ? () => { void studio.handleRemoveSynth(synthId); } : undefined}
          laneId={synthId}
          laneName={synth.name ?? ''}
          onRename={name => studio.handleSynthRename(synthId, name)}
          sceneSound={{ own: Boolean(synth.shared), scene: openScene?.name ?? 'This scene', onChange: own => studio.handleSceneSound(synthId, own) }}
          notes={synth.pattern && (
            <div className="synth-notes">
              <div className="step-tools">
                {/* Two groups with no box of their own, which the Glass look places beside and under the roll. */}
                <div className="lane-tools">
                <label>
                  Length
                  <select
                    aria-label="Sequence length"
                    title="Steps in each bar"
                    value={perBar}
                    onChange={(event) => { void studio.handleStepCountChange(synthId, Number(event.target.value)); }}
                  >
                    <option value={barLength}>{barLength} steps</option>
                    <option value={barLength * 2}>{barLength * 2} steps</option>
                  </select>
                </label>
                <label title="How many bars this lane's pattern lasts. Lanes of different lengths loop against each other">
                  Bars
                  <select aria-label={`Synth ${synthId} bars`} value={bars} onChange={(event) => { void studio.handleLaneBarsChange(synthId, Number(event.target.value)); }}>
                    {BAR_CHOICES.map(choice => <option key={choice} value={choice}>{choice}</option>)}
                  </select>
                </label>
                <button
                  className={`rack-btn ${synth.swing ? 'on' : ''}`}
                  aria-label={`Synth ${synthId} swing`}
                  aria-pressed={Boolean(synth.swing)}
                  title="Swing this lane by the drums' Swing amount: every second sixteenth plays late"
                  onClick={() => studio.handleSynthSwingChange(synthId, !synth.swing)}
                >
                  Swing
                </button>
                {bars > 1 && (
                  <span className="bar-tabs" role="group" aria-label={`Synth ${synthId} bar on show`}>
                    {Array.from({ length: bars }, (_, bar) => (
                      <button
                        key={bar}
                        className={`rack-btn ${bar === shownBar ? 'on' : ''} ${bar === playingBar ? 'playing' : ''}`}
                        aria-label={`Synth ${synthId} bar ${bar + 1}`}
                        aria-pressed={bar === shownBar}
                        onClick={() => { setViewBar(bar); setFollow(false); }}
                      >
                        {bar + 1}
                      </button>
                    ))}
                    <button className={`rack-btn ${follow ? 'on' : ''}`} aria-pressed={follow} title="Show whichever bar is playing" onClick={() => setFollow(value => !value)}>Follow</button>
                  </span>
                )}
                {bars > 1 && <CopyBar part={`Synth ${synthId}`} bar={shownBar} bars={bars} onCopy={to => studio.handleCopyLaneBar(synthId, shownBar, to)} />}
                <CopyToScene
                  part={`Synth ${synthId}'s notes`}
                  scenes={studio.scenes}
                  currentSceneId={studio.currentSceneId}
                  filled={scene => (scene.lanes[synthId] ?? []).some(step => step.active)}
                  onCopy={sceneId => studio.handleCopyPartToScene(sceneId, { synthId })}
                />
                <SharePart
                  synthId={synthId}
                  scenes={studio.scenes}
                  currentSceneId={studio.currentSceneId}
                  onShare={sceneId => void studio.handleLinkPart(synthId, sceneId)}
                  onStop={() => void studio.handleUnlinkPart(synthId)}
                />
                <PlayWith synthId={synthId} />
                <label className="lane-loop" title="Start the lane again after this many steps, so it can loop against the others: 12 steps against bars of 16 come back together every three bars. Empty plays all its steps">
                  Loop
                  <input
                    key={`${synth.pattern.id}:${synth.pattern.loop ?? ''}:${synth.pattern.steps.length}`}
                    type="number"
                    min={1}
                    max={synth.pattern.steps.length - 1}
                    step={1}
                    aria-label={`Synth ${synthId} loop length`}
                    placeholder={String(synth.pattern.steps.length)}
                    defaultValue={synth.pattern.loop ?? ''}
                    onBlur={(event) => {
                      const text = event.currentTarget.value.trim(), value = text === '' ? undefined : Math.round(Number(text));
                      const next = value !== undefined && Number.isFinite(value) && value >= 1 && value < synth.pattern!.steps.length ? value : undefined;
                      if (next !== synth.pattern!.loop) studio.handleLaneLoop(synthId, next);
                      else event.currentTarget.value = String(synth.pattern!.loop ?? '');
                    }}
                    onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                  />
                </label>
                </div>
                <div className="line-tools">
                <TransposeTool synthId={synthId} steps={synth.pattern.steps} onTranspose={semitones => studio.handleTransposeLane(synthId, semitones)} />
                <RandomizeTool synthId={synthId} onRandomize={choice => studio.handleRandomizeLane(synthId, choice)} />
                </div>
                {/* The hint and the controls share one space, sized for whichever is taller. Selecting a
                    step then never changes the height of this row, which would move the piano roll
                    under a pointer that has just pressed a cell. */}
                <div className="step-tools-swap">
                  <span className="rack-hint" aria-hidden={synth.selectedStep !== null} style={synth.selectedStep !== null ? { visibility: 'hidden' } : undefined}>Select a step above, then play a key to put a note on it. The arrow keys move along the row; click a step with a note again to clear it. In the piano roll, click several notes in one column for a chord.</span>
                  <div className="step-tools-controls" aria-hidden={synth.selectedStep === null} style={synth.selectedStep === null ? { visibility: 'hidden' } : undefined}>
                    <span className="step-tools-name">Step {toolStep + 1}</span>
                    <label>
                      Velocity
                      <input
                        type="range"
                        aria-label={`Step ${toolStep + 1} velocity`}
                        min={0}
                        max={1}
                        step={0.01}
                        value={synth.pattern.steps[toolStep]?.velocity ?? 0.7}
                        onChange={(event) => { void studio.handleStepVelocityChange(synthId, toolStep, Number(event.target.value)); }}
                      />
                      <span className="rack-readout">{Math.round((synth.pattern.steps[toolStep]?.velocity ?? 0.7) * 127)}</span>
                    </label>
                    <Toggle label={`Step ${toolStep + 1} slide`} title="Hold this note into the next step. On a mono synth the pitch glides instead of retriggering." checked={Boolean(synth.pattern.steps[toolStep]?.slide)} onChange={(on) => { void studio.handleStepSlideChange(synthId, toolStep, on); }}>Slide</Toggle>
                    <label title="How often this step plays each time the pattern comes round">
                      Chance
                      <input
                        type="range"
                        aria-label={`Step ${toolStep + 1} chance`}
                        min={0}
                        max={1}
                        step={0.05}
                        disabled={!synth.pattern.steps[toolStep]?.note}
                        value={synth.pattern.steps[toolStep]?.probability ?? 1}
                        onChange={(event) => { void studio.handleStepDetailChange(synthId, toolStep, { probability: Number(event.target.value) }); }}
                      />
                      <span className="rack-readout">{Math.round((synth.pattern.steps[toolStep]?.probability ?? 1) * 100)}%</span>
                    </label>
                    <label title="Hits packed evenly into this step's length">
                      Repeats
                      <select
                        aria-label={`Step ${toolStep + 1} repeats`}
                        disabled={!synth.pattern.steps[toolStep]?.note}
                        value={synth.pattern.steps[toolStep]?.ratchet ?? 1}
                        onChange={(event) => { void studio.handleStepDetailChange(synthId, toolStep, { ratchet: Number(event.target.value) }); }}
                      >
                        {[1, 2, 3, 4].map((count) => <option key={count} value={count}>{count}</option>)}
                      </select>
                    </label>
                    <label title="Start this step's notes late, between this step and the next">
                      Timing
                      <select
                        aria-label={`Step ${toolStep + 1} timing`}
                        disabled={!synth.pattern.steps[toolStep]?.note}
                        value={String(TIMINGS.reduce((best, [value]) => (Math.abs(value - (synth.pattern!.steps[toolStep]?.offset ?? 0)) < Math.abs(best - (synth.pattern!.steps[toolStep]?.offset ?? 0)) ? value : best), 0))}
                        onChange={(event) => { void studio.handleStepDetailChange(synthId, toolStep, { offset: Number(event.target.value) }); }}
                      >
                        {TIMINGS.map(([value, label]) => <option key={label} value={String(value)}>{label}</option>)}
                      </select>
                    </label>
                    <label title="Start each note of this step's chord a little after the one below it, like a strummed guitar">
                      Strum
                      <select
                        aria-label={`Step ${toolStep + 1} strum`}
                        disabled={!synth.pattern.steps[toolStep]?.notes?.length}
                        value={String(STRUMS.find(([value]) => value === (synth.pattern!.steps[toolStep]?.strum ?? 0))?.[0] ?? 0)}
                        onChange={(event) => { void studio.handleStepDetailChange(synthId, toolStep, { strum: Number(event.target.value) }); }}
                      >
                        {STRUMS.map(([value, label]) => <option key={label} value={String(value)}>{label}</option>)}
                      </select>
                    </label>
                    <label title="How many steps this step's notes last">
                      Note length
                      <select
                        className="note-length-select"
                        aria-label={`Step ${toolStep + 1} note length`}
                        value={synth.pattern.steps[toolStep]?.length ?? 1}
                        disabled={!synth.pattern.steps[toolStep]?.note}
                        onChange={(event) => { void studio.handleStepLengthChange(synthId, toolStep, Number(event.target.value)); }}
                      >
                        {Array.from({ length: synth.pattern.steps.length - toolStep }, (_, index) => (
                          <option key={index + 1} value={index + 1}>{index + 1} {index === 0 ? 'step' : 'steps'}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              </div>
              <KeyboardPanel
                recording={studio.recording}
                onRecordingChange={studio.setRecording}
                quantize={studio.quantize}
                onQuantizeChange={studio.setQuantize}
                mode={synth.keyboardMode}
                onModeChange={(mode) => studio.handleKeyboardModeChange(synthId, mode)}
                pattern={synth.pattern}
                lane={synthId}
                isPlaying={synth.isPlaying}
                selectedStep={synth.selectedStep}
                octaveShift={synth.octaveShift}
                onOctaveShift={(direction) => studio.handleOctaveShift(synthId, direction)}
                holdEnabled={Boolean(params.hold)}
                releaseSignal={synth.forceReleaseSignal}
                computerKeyNotes={studio.computerKeyNotes}
                onStepSelect={(step) => { studio.handleStepSelect(synthId, step); }}
                onNoteAssign={(stepIndex, note, on, offset) => { void studio.handlePianoRollNoteAssign(synthId, stepIndex, note, on, offset); }}
                onNoteLength={(stepIndex, length, note) => { void studio.handleStepLengthChange(synthId, stepIndex, length, note); }}
                firstStep={firstStep}
                visibleSteps={perBar}
                signature={signature}
                onClearPattern={() => { void studio.handleClearPatternNotes(synthId); }}
                onNotePlay={(note) => { void studio.handleNotePlay(synthId, note); }}
                onNoteRelease={(note) => { void studio.handleNoteRelease(synthId, note); }}
              />
            </div>
          )}
        />
      )}
      </AutomationPlayback.Provider>
      </AutomatedParams.Provider>
    </section>
  );
}

export default tracked(SynthModule, 'synth');
