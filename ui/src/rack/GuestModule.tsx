import { useHandOvers } from '../hooks/useHandedTo';
import { hasDrums } from '../services/guestInput';
import { useEffect, useRef, useState } from 'react';
import type { Studio } from '../studio/useStudio';
import { tracked } from '../studio/tracked';
import { createGuestPlayer, createGuestTap, type GuestPlayer } from '../hooks/guestAudio';
import { getAudioContext } from '../hooks/browserAudio';
import { guestInputs } from '../services/guestInput';
import { guestNotes, laneReturns } from '../services/guestNotes';
import { browserGuestFiles, guestFileIds, isGuestFileId, storeGuestFile } from '../services/guestFiles';
import { localService } from '../services/localService';
import { importMessage, soundInbox } from '../services/receiveSounds';
import {
  GUEST_LATENCY_MS, GUEST_PROTOCOL, guestCapture, guestLink, guestOrigin, isTrustedOrigin, trustOrigin, wallAtContextTime,
  type Guest, type GuestTransport,
  GUEST_SEND_NAMES, NO_SENDS,
} from '../services/guests';
import Knob from '../components/Knob';
import UnitHelp, { UNIT_HELP } from './UnitHelp';

const STATE_POLL_MS = 4000;
const ANSWER_WAIT_MS = 6000;
const READOUT_MS = 500;
// How long a scene change waits for a guest to hand over its settings.
const CAPTURE_WAIT_MS = 400;

type Status = 'asking' | 'loading' | 'ready' | 'unanswered';
// What the unit can tell about a connected guest's sound.
interface Readout { blocks: number; late: number; latencyMs: number; failed: boolean; silentFor: number }

// One guest instrument: another creator's page in a frame, kept in time with the transport,
// with its sound brought into the mixer and its settings saved in the project.
function GuestModule({ studio, guest, onHelp }: { studio: Studio; guest: Guest; onHelp?: (section: string) => void }) {
  const origin = guestOrigin(guest.url);
  const [allowed, setAllowed] = useState(() => isTrustedOrigin(origin));
  const [status, setStatus] = useState<Status>('loading');
  const [reported, setReported] = useState('');
  const [readout, setReadout] = useState<Readout>({ blocks: 0, late: 0, latencyMs: GUEST_LATENCY_MS, failed: false, silentFor: 0 });
  const [open, setOpen] = useState(true);
  const [reloads, setReloads] = useState(0);
  const [removing, setRemoving] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const playerRef = useRef<GuestPlayer | null>(null);
  const guestRef = useRef(guest);
  guestRef.current = guest;
  // The guest's settings as last agreed with it: what it last reported, or what it was last sent.
  const savedState = useRef(JSON.stringify(guest.state ?? null));
  // Goes up each time settings are sent to the guest, so an answer to an earlier question, about
  // settings it no longer has, is not saved over the new ones.
  const epoch = useRef(0);
  const link = useRef<{ ready: boolean; send: (message: Record<string, unknown>) => void } | null>(null);

  // Settings that change from outside the guest, by opening another scene or a song moving on to
  // one, by sync or by restoring a version, are handed to it. A change of scene always does so,
  // even to the same settings: the guest may have been altered since it was last asked, and any
  // answer still on its way belongs to the scene that was left.
  const stateText = JSON.stringify(guest.state ?? null);
  const sceneId = studio.currentSceneId;
  const shownScene = useRef(sceneId);
  useEffect(() => {
    const sceneChanged = shownScene.current !== sceneId;
    shownScene.current = sceneId;
    if (!sceneChanged && stateText === savedState.current) return;
    savedState.current = stateText;
    epoch.current += 1;
    if (link.current?.ready && guestRef.current.state !== undefined) link.current.send({ type: 'setState', state: guestRef.current.state });
  }, [stateText, sceneId]);

  // The drum kit soloed silences a guest, unless the drums are heard through it; which guest has them can change.
  useHandOvers();
  const level = guest.muted || (studio.kitMix.solo && !hasDrums(guest.id)) ? 0 : guest.volume;
  const levelRef = useRef(level);
  levelRef.current = level;
  useEffect(() => { playerRef.current?.setVolume(level); }, [level]);
  const sendsKey = JSON.stringify(guest.sends ?? null);
  useEffect(() => { playerRef.current?.setSends(guestRef.current.sends); }, [sendsKey]);
  const [showSends, setShowSends] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    setStatus('loading');
    const id = guestRef.current.id;
    const send = (message: Record<string, unknown>) => {
      frameRef.current?.contentWindow?.postMessage({ discobotGuest: GUEST_PROTOCOL, ...message }, origin);
    };
    const sendTransport = (transport: GuestTransport) => send({ type: 'transport', ...transport });
    let ready = false;
    link.current = { ready: false, send };
    let latencyMs = GUEST_LATENCY_MS;
    let playingSince = 0, blocksAtStart = 0;
    // "hello" may be sent again: it is how the guest learns it must play earlier.
    const hello = () => { send({ type: 'hello', host: 'discobot', latencyMs }); guestLink.connect(id, latencyMs); };

    // A guest that lists 'input' may take one of Discobot's voices (services/guestInput). It is
    // told which there are, and told whenever the voice it has is no longer its own.
    // One that lists 'notes' is told of the same voices, and may play a lane's notes (services/guestNotes).
    let takesInput = false, takesNotes = false, toldSources = '', toldSelection: string | null = null;
    let tap: ReturnType<typeof createGuestTap> | null = null;
    const tellInput = () => {
      if (!ready || !(takesInput || takesNotes)) return;
      const sources = guestInputs.sources(), text = JSON.stringify(sources);
      if (text !== toldSources) { toldSources = text; send({ type: 'sources', sources }); }
      if (!takesInput) return;
      const now = guestInputs.current(id);
      if (now !== toldSelection) { toldSelection = now; send({ type: 'inputSelected', source: now }); }
    };
    // The voice in blocks, each stamped with when it would have been heard in the mix: it is
    // played that much early, so the guest has it in time to send it back on the beat.
    const sendInput = (frame: number, left: Float32Array, right: Float32Array) => {
      const source = guestInputs.current(id), entry = source ? guestInputs.get(source) : undefined;
      const target = frameRef.current?.contentWindow;
      if (!entry || !target) return;
      const context = getAudioContext();
      const wall = wallAtContextTime(context, frame / context.sampleRate) + entry.leadMs;
      target.postMessage({ discobotGuest: GUEST_PROTOCOL, type: 'input', source, wall, sampleRate: context.sampleRate, left, right }, origin, [left.buffer, right.buffer]);
    };
    const stopInput = guestInputs.subscribe(tellInput);
    // Every player of this guest's shares one latency: whichever finds its sound late, all are held back
    // by the new one, and the guest, its voices and its notes are told to be that much earlier.
    const lanePlayers = new Map<string, GuestPlayer>();
    const players = () => [...(playerRef.current ? [playerRef.current] : []), ...lanePlayers.values()];
    const raiseLatency = (next: number) => {
      const by = next - latencyMs;
      guestInputs.latencyRaised(id, by);
      guestNotes.latencyRaised(id, by);
      latencyMs = next;
      players().forEach(player => player.setLatency(next));
      hello();
    };
    // A lane no longer played by this guest takes no more of its sound; what is on its way rings out.
    const stopNotes = guestNotes.subscribe(() => {
      for (const [source, player] of lanePlayers) {
        if (guestNotes.plays(id, source)) continue;
        lanePlayers.delete(source);
        setTimeout(() => player.dispose(), latencyMs + 200);
      }
    });
    const blocksHeard = () => players().reduce((sum, player) => sum + player.stats.blocks, 0);

    // A guest that lists 'files' may keep files with the project (services/guestFiles). It may
    // have back only a file its own settings in this project name, or one it stored since it loaded.
    let keepsFiles = false;
    const storedHere = new Set<string>();
    const answerFile = (id: string, file: string, message: Record<string, unknown>, transfer: Transferable[] = []) => {
      frameRef.current?.contentWindow?.postMessage({ discobotGuest: GUEST_PROTOCOL, type: 'file', id, file, ...message }, origin, transfer);
    };
    const getFile = async (id: string, file: unknown) => {
      if (!isGuestFileId(file)) { answerFile(id, String(file).slice(0, 100), { error: 'missing' }); return; }
      const named = storedHere.has(file) || guestFileIds(localService.exportProject().project, guestRef.current.id).includes(file);
      const kept = named ? await browserGuestFiles().get(file).catch(() => undefined) : undefined;
      if (kept) answerFile(id, file, { mime: kept.type, data: kept.data }, [kept.data]);
      else answerFile(id, file, { error: 'missing' });
    };

    const onMessage = (event: MessageEvent) => {
      // Only this guest's own frame, at the address it was loaded from, is listened to.
      if (event.source !== frameRef.current?.contentWindow || event.origin !== origin) return;
      // Drum sounds the guest sends to the drum lanes go through Import Kit (docs/SEND_PROTOCOL.md).
      const sent = importMessage(event.data);
      if (sent?.type === 'sounds') {
        const target = event.source as Window;
        void soundInbox.take(sent, origin, answer => target.postMessage({ discobotImport: 1, ...answer }, origin));
        return;
      }
      const data = event.data as Record<string, unknown> | null;
      if (!data || typeof data !== 'object' || data.discobotGuest !== GUEST_PROTOCOL) return;
      if (data.type === 'ready') {
        // A guest that loads again starts with none of Discobot's voices.
        guestInputs.release(id);
        guestNotes.leave(id);
        toldSources = ''; toldSelection = null;
        takesInput = Array.isArray(data.features) && data.features.includes('input');
        takesNotes = Array.isArray(data.features) && data.features.includes('notes');
        keepsFiles = Array.isArray(data.features) && data.features.includes('files');
        // A list that leaves sound out is a guest that makes none; no list at all says nothing either way.
        guestLink.setSilent(id, Array.isArray(data.features) && !data.features.includes('audio'));
        ready = true;
        link.current = { ready: true, send };
        setStatus('ready');
        const told = typeof data.name === 'string' ? data.name.trim().slice(0, 60) : '';
        setReported(told);
        // Until the guest says what it is called, it goes by its site's name.
        if (told && guestRef.current.name === new URL(guestRef.current.url).hostname) void studio.handleGuestChange(id, { name: told });
        if (takesNotes) guestNotes.join(id, told || guestRef.current.name || 'Guest', latencyMs, send);
        hello();
        if (guestRef.current.state !== undefined) send({ type: 'setState', state: guestRef.current.state });
        send({ type: 'audio', on: true });
        sendTransport(guestLink.transport());
        tellInput();
      } else if (data.type === 'selectNotes') {
        if (takesNotes) guestNotes.select(id, data.sources);
      } else if (data.type === 'notesLate') {
        if (takesNotes) guestNotes.late(id, data.ms);
      } else if (data.type === 'selectInput') {
        if (!takesInput) return;
        const name = guestRef.current.name || guestOrigin(guestRef.current.url) || 'Guest';
        const now = guestInputs.select(id, name, data.source, latencyMs);
        if (now && !tap) {
          tap = createGuestTap(sendInput);
          void tap.ready.then(node => { if (node) guestInputs.setTap(id, node); }, () => {});
        }
        // Answered every time, even when nothing changed.
        toldSelection = now;
        send({ type: 'inputSelected', source: now });
      } else if (data.type === 'putFile' && keepsFiles) {
        const id = String(data.id).slice(0, 100);
        void storeGuestFile(browserGuestFiles(), data.data, data.mime).then((answer) => {
          if (answer.ok) storedHere.add(answer.file);
          send(answer.ok ? { type: 'fileStored', id, file: answer.file } : { type: 'fileStored', id, error: answer.error });
        });
      } else if (data.type === 'getFile' && keepsFiles) {
        void getFile(String(data.id).slice(0, 100), data.file);
      } else if (data.type === 'inputLate') {
        guestInputs.late(id, data.ms);
      } else if (data.type === 'state') {
        // An answer to a question asked before the guest was last given settings describes the old ones.
        const asked = String(data.id);
        if (asked !== `ask:${epoch.current}` && !asked.startsWith(`ask:${epoch.current}:`)) return;
        const done = waiting.get(asked);
        waiting.delete(asked);
        let text: string;
        try { text = JSON.stringify(data.state ?? null); } catch { done?.(); return; }
        if (text === savedState.current) { done?.(); return; }
        savedState.current = text;
        void studio.handleGuestChange(id, { state: data.state }).then(() => done?.(), () => done?.());
      } else if (data.type === 'stateChanged') {
        send({ type: 'getState', id: `ask:${epoch.current}` });
      } else if (data.type === 'audio' && data.source !== undefined) {
        // The sound of a lane whose notes this guest plays, and of no other: it comes in through the lane.
        if (!guestNotes.plays(id, data.source)) return;
        const source = data.source as string;
        let player = lanePlayers.get(source);
        if (!player) lanePlayers.set(source, player = createGuestPlayer(raiseLatency, latencyMs, undefined, laneReturns.for(source)));
        if (player.push(data.wall, data.sampleRate, data.left, data.right)) guestCapture.feed(source, data.wall as number, data.sampleRate as number, data.left as Float32Array, data.right as Float32Array, latencyMs);
      } else if (data.type === 'audio') {
        if (!playerRef.current) {
          // Whatever it said, it does make sound.
          guestLink.setSilent(id, false);
          // A voice handed to this guest is played earlier by as much as the guest is told to be.
          playerRef.current = createGuestPlayer(raiseLatency, latencyMs);
          playerRef.current.setVolume(levelRef.current);
          playerRef.current.setSends(guestRef.current.sends);
        }
        // This runs for every block of audio, many times a second, so it must not re-render anything.
        if (playerRef.current.push(data.wall, data.sampleRate, data.left, data.right)) {
          // While an export is being recorded, the same audio is kept for it.
          guestCapture.feed(id, data.wall as number, data.sampleRate as number, data.left as Float32Array, data.right as Float32Array, latencyMs);
        }
      }
    };
    window.addEventListener('message', onMessage);
    const noteTransport = (transport: GuestTransport) => {
      playingSince = transport.playing ? Date.now() : 0;
      blocksAtStart = blocksHeard();
    };
    noteTransport(guestLink.transport());
    const stopTransport = guestLink.subscribe((transport) => {
      noteTransport(transport);
      if (!ready) return;
      if (!transport.playing) players().forEach(player => player.clear());
      sendTransport(transport);
    });
    // The guest cannot tell Discobot every time a knob moves, so its settings are asked for now and then.
    // Fetches the guest's settings now and resolves once they are saved, or after a short wait if
    // the guest does not answer.
    const waiting = new Map<string, () => void>();
    let asks = 0;
    guestLink.onCapture(id, () => new Promise<void>((resolve) => {
      if (!ready) { resolve(); return; }
      const ask = `ask:${epoch.current}:${++asks}`;
      waiting.set(ask, resolve);
      send({ type: 'getState', id: ask });
      setTimeout(() => { waiting.delete(ask); resolve(); }, CAPTURE_WAIT_MS);
    }));
    const poll = setInterval(() => { if (ready) send({ type: 'getState', id: `ask:${epoch.current}` }); }, STATE_POLL_MS);
    const unanswered = setTimeout(() => { if (!ready) setStatus('unanswered'); }, ANSWER_WAIT_MS);
    // What is shown about the sound is refreshed a couple of times a second, not per block.
    const show = setInterval(() => {
      const stats = playerRef.current?.stats;
      const blocks = blocksHeard();
      setReadout({
        blocks, late: players().reduce((sum, player) => sum + player.stats.late, 0), latencyMs, failed: stats?.failed ?? false,
        silentFor: playingSince > 0 && blocks === blocksAtStart && !guestLink.isSilent(id) ? Date.now() - playingSince : 0,
      });
    }, READOUT_MS);
    return () => {
      window.removeEventListener('message', onMessage);
      // A guest removed or reloaded gives back the voice it had, at once.
      stopInput();
      guestInputs.release(id);
      guestInputs.setTap(id, null);
      // And every lane it played, which Discobot's own voice plays from the next note.
      stopNotes();
      guestNotes.leave(id);
      lanePlayers.forEach(player => player.dispose());
      lanePlayers.clear();
      tap?.dispose();
      stopTransport();
      clearInterval(poll);
      clearInterval(show);
      clearTimeout(unanswered);
      guestLink.disconnect(id);
      link.current = null;
      playerRef.current?.dispose();
      playerRef.current = null;
    };
  }, [allowed, origin, guest.url, reloads, studio.handleGuestChange]);

  const name = guest.name || reported || origin;
  // Plain statements of what is wrong, when something is, so a silent guest explains itself.
  const trouble = status !== 'ready' ? ''
    : readout.failed ? 'Discobot could not set up the sound for this guest. Reload the page.'
      : readout.silentFor > 2500 ? 'Playing, but no sound has arrived from this guest. Click inside it once; some browsers need that before a page in a frame may make sound.'
        : readout.latencyMs > GUEST_LATENCY_MS ? `Sound from this guest takes longer than usual to arrive in this browser, so it now plays ${readout.latencyMs} ms ahead to stay in time. Pressing play takes a little longer to start.`
          : '';
  return (
    <section
      className="rack-unit guest-unit"
      aria-label={`Guest instrument ${name}`}
      data-unit="guests"
      data-status={allowed ? status : 'asking'}
      data-audio-blocks={readout.blocks}
      data-late-blocks={readout.late}
      data-latency={readout.latencyMs}
    >
      <div className="rack-row">
        <div className={onHelp ? 'rack-plate static helped' : 'rack-plate static'}>
          <b>Guest</b>
          <span title={guest.url}>{name}</span>
          {onHelp && <UnitHelp about={`guest ${name}`} section={UNIT_HELP.guests} onHelp={onHelp} />}
        </div>
        <div className="rack-ms">
          <button className={guest.muted ? 'on' : ''} aria-label={`Mute guest ${name}`} aria-pressed={guest.muted} onClick={() => { void studio.handleGuestChange(guest.id, { muted: !guest.muted }); }}>M</button>
        </div>
        <span className="rack-hint guest-status" role="status">
          {!allowed ? 'Not loaded'
            : status === 'ready' ? `Connected · from ${origin}`
              : status === 'unanswered' ? 'This page has not answered. It may not support Discobot yet, so it will not follow the tempo or go through the mixer.'
                : 'Loading…'}
        </span>
        <div className="rack-grow" />
        <button className={`rack-btn ${showSends ? 'on' : ''}`} aria-pressed={showSends} title="Show this guest's sends to the shared effects" onClick={() => setShowSends(value => !value)}>Sends</button>
        <button className="rack-btn" onClick={() => setOpen(value => !value)} aria-expanded={open}>{open ? 'Hide' : 'Show'}</button>
        <button className="rack-btn" disabled={!allowed} title="Load the guest's page again" onClick={() => setReloads(count => count + 1)}>Reload</button>
        {removing ? (
          // Asked for here in the page, not in a browser dialog, which a browser can be told to stop showing.
          <span className="guest-confirm" role="group" aria-label={`Remove ${name}?`}>
            <button className="rack-btn danger" autoFocus onClick={() => { void studio.handleRemoveGuest(guest.id); }}>Remove It</button>
            <button className="rack-btn" onClick={() => setRemoving(false)}>Keep</button>
          </span>
        ) : (
          <button className="rack-btn danger" title="Take this guest out of the project" onClick={() => setRemoving(true)}>Remove</button>
        )}
        <Knob
          size="small"
          label="Level"
          ariaLabel={`Guest ${name} level`}
          value={guest.volume}
          defaultValue={0.8}
          displayValue={`${Math.round(guest.volume * 100)}%`}
          parseInputValue={(input) => { const value = Number.parseFloat(input); return Number.isFinite(value) ? value / 100 : null; }}
          onChange={(value) => { void studio.handleGuestChange(guest.id, { volume: value }); }}
          color="#f1f1ee"
        />
      </div>
      {showSends && (
        <div className="rack-row guest-sends">
          <span className="step-tools-name">Sends</span>
          <div className="rack-knobs">
            {GUEST_SEND_NAMES.map((send) => {
              const value = guest.sends?.[send] ?? 0;
              return (
                <Knob
                  key={send}
                  size="small"
                  label={{ reverb: 'Reverb', delay: 'Delay', drive: 'Drive', phaser: 'Phaser', chorus: 'Chorus', auxA: 'Aux A', auxB: 'Aux B' }[send]}
                  ariaLabel={`Guest ${name} ${send} send`}
                  value={value}
                  defaultValue={0}
                  displayValue={`${Math.round(value * 100)}%`}
                  parseInputValue={(input) => { const parsed = Number.parseFloat(input); return Number.isFinite(parsed) ? parsed / 100 : null; }}
                  onChange={(next) => { void studio.handleGuestChange(guest.id, { sends: { ...NO_SENDS, ...guest.sends, [send]: next } }); }}
                  tooltip={send.startsWith('aux') ? `How much of this guest goes to aux bus ${send.slice(3)}` : `How much of this guest goes to the shared ${send}`}
                  color="#f1f1ee"
                />
              );
            })}
          </div>
        </div>
      )}
      {trouble && <p className="guest-trouble" role="alert">{trouble}</p>}
      {!allowed ? (
        <div className="guest-ask">
          <p>
            This project uses a guest instrument from <strong>{origin}</strong>. Loading it opens that site's page inside Discobot, which contacts that site.
            The page cannot read your projects or your account.
          </p>
          <button className="rack-btn go" onClick={() => { trustOrigin(origin); setAllowed(true); }}>Load It</button>
        </div>
      ) : (
        <>
          <iframe
            key={reloads}
            ref={frameRef}
            className="guest-frame"
            hidden={!open}
            title={`${name} (guest instrument)`}
            src={guest.url}
            // The page is from another site (see guestUrl), so it keeps its own storage and scripts without
            // gaining any access to Discobot's. The one exception is FIRST_PARTY_GUESTS, which this does not keep apart.
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
            allow="autoplay"
            referrerPolicy="no-referrer"
            // A guest may send drum sounds here instead of opening a tab of Discobot to take them.
            onLoad={() => frameRef.current?.contentWindow?.postMessage({ discobotImport: 1, type: 'ready' }, origin)}
          />
          <p className="rack-hint">A guest plays live and needs a connection to its own site. Its settings, level and mute are kept per scene, like each lane's notes. Every audio export records it first by playing the music through; it is not in MIDI.</p>
        </>
      )}
    </section>
  );
}

export default tracked(GuestModule, 'guest');
