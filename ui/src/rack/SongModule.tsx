import { useState } from 'react';
import type { Studio } from '../studio/useStudio';
import type { Song } from '../types';
import { MAX_REPEATS, MAX_SONG_ENTRIES, moveSongEntry, songClock, songLengthBars, songSeconds } from '../services/songPlayback';
import { dragClass, useDragOrder } from './useDragOrder';
import { TIME_SIGNATURES } from '../services/patternLength';
import { storeSongView, storedSongView, type SongView } from '../services/songView';
import ConfirmDialog from './ConfirmDialog';
import SongPlaylist from './SongPlaylist';
import TrackTimeline from './TrackTimeline';
import { SCENE_COLORS, SCENE_COLOR_NAMES } from '../services/sceneColors';
import { useGlass } from '../hooks/useLook';
import UnitHelp, { UNIT_HELP } from './UnitHelp';
import UnitFold, { useFolded } from './UnitFold';
import { tracked } from '../studio/tracked';
import { sceneLengthIn, sceneSignatureIn, sceneTempoIn } from '../studio/studioState';
import Toggle from '../components/Toggle';

// Scenes are one-bar sections of the whole arrangement; the song is the order they play in.
// Everything below this module in the rack shows, and edits, the selected scene.
function SongModule({ studio, onHelp }: { studio: Studio; onHelp?: (section: string) => void }) {
  const { scenes, currentSceneId, song, playMode, songPosition, songStartEntry } = studio;
  const [view, setView] = useState<SongView>(storedSongView);
  const folded = useFolded('song');
  const glass = useGlass();
  const showAs = (next: SongView) => { setView(next); storeSongView(next); };
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const current = scenes.find(scene => scene.id === currentSceneId);
  const nameOf = (sceneId: string) => scenes.find(scene => scene.id === sceneId)?.name ?? '?';
  const colorOf = (sceneId: string) => scenes.find(scene => scene.id === sceneId)?.color;
  const lengthOf = sceneLengthIn(studio.sceneInfo);
  const bars = songLengthBars(song, lengthOf);
  const setEntries = (entries: Song['entries']) => studio.handleSongChange({ entries });
  // A scene or a block dragged to another place, or a scene moved with Alt and an arrow.
  const sceneOrder = useDragOrder('scenes', (from, to) => { void studio.handleSceneMove(scenes[from].id, to); }, true);
  const blockOrder = useDragOrder('blocks', (from, to) => {
    const order = moveSongEntry(song.entries, songStartEntry, from, to);
    setEntries(order.entries);
    if (order.start !== songStartEntry) studio.setSongStartEntry(order.start);
  });

  const commitRename = () => {
    const name = draftName.trim();
    if (renaming && name) void studio.handleSceneRename(renaming, name);
    setRenaming(null);
  };

  return (
    <section className="rack-unit song-module" aria-label="Song module" data-unit="song" data-folded={folded ? 'true' : undefined}>
      <div className="rack-row">
        <div className={onHelp ? 'rack-plate static helped' : 'rack-plate static'}>
          <b>Scenes</b>
          <span>Song sections</span>
          {onHelp && <UnitHelp about="scenes and the song" section={UNIT_HELP.song} onHelp={onHelp} />}
          <UnitFold unit="song" about="the song" />
        </div>
        {!folded && (<>
        <div className="scene-strip" role="group" aria-label="Scenes">
          {scenes.map((scene, index) => (renaming === scene.id ? (
            <input
              key={scene.id}
              autoFocus
              className="scene-name-input"
              aria-label="Scene name"
              maxLength={40}
              value={draftName}
              onChange={(event) => setDraftName(event.target.value)}
              onBlur={commitRename}
              onKeyDown={(event) => {
                if (event.key === 'Enter') commitRename();
                if (event.key === 'Escape') setRenaming(null);
              }}
            />
          ) : (
            <button
              key={scene.id}
              {...sceneOrder.item(index, scenes.length)}
              className={`scene-chip ${scene.id === currentSceneId ? 'on' : ''} ${dragClass(sceneOrder.dragging, index)}`}
              data-color={scene.color}
              aria-label={`Scene: ${scene.name}`}
              aria-pressed={scene.id === currentSceneId}
              aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
              title={`${scene.id === currentSceneId ? 'This scene is open in the rack below' : 'Open this scene for editing'}. Drag it, or press Alt and an arrow key, to move it along`}
              onClick={() => { void studio.handleSceneSelect(scene.id); }}
            >
              {scene.name}
            </button>
          )))}
        </div>
        <div className="rack-grow" />
        <button className="rack-btn" onClick={() => { void studio.handleSceneAdd(false); }} title="Add a scene that starts as a copy of this one">+ Copy</button>
        <button className="rack-btn" onClick={() => { void studio.handleSceneAdd(true); }} title="Add a scene with no notes or drum hits">+ Empty</button>
        <button
          className="rack-btn"
          disabled={!current}
          onClick={() => { if (current) { setDraftName(current.name); setRenaming(current.id); } }}
          title="Rename the open scene"
        >
          Rename
        </button>
        <label className="scene-color" title="Mark the open scene with a colour, shown on it here and on its blocks in the song">
          Colour
          <select
            aria-label="Colour of the open scene"
            disabled={!current}
            value={current?.color ?? ''}
            onChange={(event) => { if (current) void studio.handleSceneColor(current.id, event.target.value); }}
          >
            <option value="">None</option>
            {SCENE_COLORS.map(color => <option key={color} value={color}>{glass && color === 'teal' ? 'Sky' : SCENE_COLOR_NAMES[color]}</option>)}
          </select>
        </label>
        <label className="scene-color scene-time" title="The open scene's time signature: how long a bar is and where its beats fall. Every lane and the drums change with it. A shorter bar cuts off the steps at its end; Undo brings them back">
          Time
          <select
            aria-label="Time signature of the open scene"
            disabled={!current}
            value={studio.signature}
            onChange={(event) => studio.handleSceneSignature(event.target.value)}
          >
            {TIME_SIGNATURES.map(signature => <option key={signature} value={signature}>{signature}</option>)}
          </select>
        </label>
        <label className="scene-color scene-time scene-tempo" title="How fast the open scene plays, so a song can slow for its break or speed up. Leave it empty to play the scene at the song's tempo">
          Tempo
          <input
            key={`${current?.id}:${current?.tempo ?? ''}`}
            type="number"
            min={20}
            max={400}
            step={1}
            aria-label="Tempo of the open scene"
            disabled={!current}
            placeholder={String(studio.globalTempo)}
            defaultValue={current?.tempo ?? ''}
            onBlur={(event) => {
              if (!current) return;
              const text = event.currentTarget.value.trim(), tempo = text === '' ? undefined : Number(text);
              const next = tempo !== undefined && Number.isFinite(tempo) ? tempo : undefined;
              if (next !== current.tempo) void studio.handleSceneTempo(current.id, next);
            }}
            onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
          />
        </label>
        <label className="scene-color scene-time scene-tempo" title="The tempo the open scene reaches by its last step, moving there evenly from its own tempo: faster for an accelerando, slower for a ritardando. Leave it empty to keep one tempo">
          To
          <input
            key={`${current?.id}:${current?.tempoTo ?? ''}`}
            type="number"
            min={20}
            max={400}
            step={1}
            aria-label="Tempo the open scene moves to"
            disabled={!current}
            placeholder="—"
            defaultValue={current?.tempoTo ?? ''}
            onBlur={(event) => {
              if (!current) return;
              const text = event.currentTarget.value.trim(), tempo = text === '' ? undefined : Number(text);
              const next = tempo !== undefined && Number.isFinite(tempo) ? tempo : undefined;
              if (next !== current.tempoTo) void studio.handleSceneTempoTo(current.id, next);
            }}
            onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
          />
        </label>
        <button
          className="rack-btn danger"
          disabled={!current || scenes.length < 2}
          onClick={() => { if (current) setDeleting(current.id); }}
          title={scenes.length < 2 ? 'A project needs at least one scene' : 'Delete the open scene'}
        >
          Delete
        </button>
        </>)}
      </div>

      {!folded && (<>
      <div className="rack-row song-row">
        <div className="rack-plate static">
          <b>Song</b>
          <span>{bars} {bars === 1 ? 'bar' : 'bars'} · {songClock(songSeconds(song, lengthOf, studio.globalTempo, sceneSignatureIn(studio.sceneInfo), sceneTempoIn(studio.sceneInfo)))}</span>
        </div>
        <div className="rack-ms mode-toggle" role="group" aria-label="Play mode">
          <button
            className={playMode === 'pattern' ? 'on' : ''}
            aria-pressed={playMode === 'pattern'}
            onClick={() => studio.setPlayMode('pattern')}
            title="Play loops the open scene"
          >
            Scene
          </button>
          <button
            className={playMode === 'song' ? 'on' : ''}
            aria-pressed={playMode === 'song'}
            onClick={() => studio.setPlayMode('song')}
            title="Play follows the song from the marked block"
          >
            Song
          </button>
        </div>
        {view !== 'blocks' ? <div className="rack-grow" /> : <div className="song-chain" role="group" aria-label="Song order">
          {song.entries.map((entry, index) => {
            const playing = songPosition?.entryIndex === index;
            const move = (to: number) => {
              const next = [...song.entries];
              next.splice(to, 0, ...next.splice(index, 1));
              setEntries(next);
              studio.setSongStartEntry(to);
            };
            return (
              <div
                key={`${entry.sceneId}-${index}`}
                {...blockOrder.item(index, song.entries.length)}
                className={`song-block ${playing ? 'playing' : ''} ${songStartEntry === index ? 'start' : ''} ${dragClass(blockOrder.dragging, index)}`}
                data-color={colorOf(entry.sceneId)}
                role="group"
                aria-label={`Song block ${index + 1}: ${nameOf(entry.sceneId)}`}
              >
                <button
                  className="song-block-name"
                  aria-pressed={songStartEntry === index}
                  title="Play the song from here (at once, if it is playing) and open this scene"
                  onClick={() => studio.handleSongJump(index, entry.sceneId)}
                >
                  {nameOf(entry.sceneId)}
                  <span className="song-block-count">
                    {playing && songPosition ? `${songPosition.repeat + 1}/${entry.repeats}` : `×${entry.repeats}`}
                  </span>
                </button>
                <span className="song-block-tools">
                  <button aria-label={`Fewer repeats for block ${index + 1}`} disabled={entry.repeats <= 1} onClick={() => setEntries(song.entries.map((item, i) => (i === index ? { ...item, repeats: item.repeats - 1 } : item)))}>−</button>
                  <button aria-label={`More repeats for block ${index + 1}`} disabled={entry.repeats >= MAX_REPEATS} onClick={() => setEntries(song.entries.map((item, i) => (i === index ? { ...item, repeats: item.repeats + 1 } : item)))}>+</button>
                  <button aria-label={`Move block ${index + 1} earlier`} disabled={index === 0} onClick={() => move(index - 1)}>◀</button>
                  <button aria-label={`Move block ${index + 1} later`} disabled={index === song.entries.length - 1} onClick={() => move(index + 1)}>▶</button>
                  <button aria-label={`Remove block ${index + 1} from the song`} disabled={song.entries.length < 2} onClick={() => setEntries(song.entries.filter((_, i) => i !== index))}>✕</button>
                </span>
              </div>
            );
          })}
          <button
            className="rack-btn"
            disabled={!current || song.entries.length >= MAX_SONG_ENTRIES}
            onClick={() => { if (current) setEntries([...song.entries, { sceneId: current.id, repeats: 1 }]); }}
            title="Add the open scene to the end of the song"
          >
            + Add {current?.name ?? 'scene'}
          </button>
        </div>}
        <div className="song-view" role="group" aria-label="Song layout">
          <button
            className={`rack-btn ${view === 'blocks' ? 'on' : ''}`}
            aria-pressed={view === 'blocks'}
            onClick={() => showAs('blocks')}
            title="Show the song as a row of blocks"
          >
            Blocks
          </button>
          <button
            className={`rack-btn ${view === 'playlist' ? 'on' : ''}`}
            aria-pressed={view === 'playlist'}
            onClick={() => showAs('playlist')}
            title="Show the song as a list, a row for each part with its length and times"
          >
            Playlist
          </button>
          <button
            className={`rack-btn ${view === 'timeline' ? 'on' : ''}`}
            aria-pressed={view === 'timeline'}
            onClick={() => showAs('timeline')}
            title="Show the song along a timeline, with its audio tracks of recordings under it"
          >
            Timeline
          </button>
        </div>
        <Toggle className="song-loop" label="Loop the song" title="When the song reaches the end, start it again" checked={song.loop} onChange={(on) => studio.handleSongChange({ loop: on })}>Loop</Toggle>
      </div>
      {view === 'playlist' && <SongPlaylist studio={studio} />}
      {view === 'timeline' && <TrackTimeline studio={studio} />}
      </>)}
      {deleting && (() => {
        const scene = scenes.find(entry => entry.id === deleting);
        if (!scene) return null;
        return (
          <ConfirmDialog
            title="Delete this scene?"
            confirmLabel="Delete"
            onCancel={() => setDeleting(null)}
            onConfirm={() => { setDeleting(null); void studio.handleSceneDelete(scene.id); }}
          >
            Delete the scene "{scene.name}"? Its notes and drum hits are lost and it is removed from the song.
          </ConfirmDialog>
        );
      })()}
    </section>
  );
}

export default tracked(SongModule, 'song');
