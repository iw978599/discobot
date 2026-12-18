import { useEffect, useRef, useState } from 'react';
import { AccountError, accountsEnabled, songsApi, type UserSongs } from '../services/account';
import { SHORT_PREFIX } from '../services/shareLink';
import { localService } from '../services/localService';
import { renderProjectWav } from '../services/renderSong';
import { DEFAULT_DRUM_FX, DEFAULT_EFFECTS_LOOP, DEFAULT_PARAMS, createDefaultDrumState } from '../studio/studioState';
import './rack.css';

const day = (time: number) => new Date(time).toLocaleDateString(undefined, { dateStyle: 'medium' });

const UNAVAILABLE = 'Pages of published songs are not available here yet.';
const UNREACHABLE = 'The song server could not be reached. Check your connection and try again.';

type Found = { state: 'looking' } | { state: 'listed'; list: UserSongs } | { state: 'failed'; problem: string; retry: boolean };

// The page one person's link opens: the songs they have published, each leading to its own
// page. It is only reached by its link; there is no list of people and nothing to search.
// `username` is empty when the link names something that could not be a username.
export default function UserSongsPage({ username }: { username: string }) {
  const [found, setFound] = useState<Found>({ state: 'looking' });
  const [attempt, setAttempt] = useState(0);
  // The one song being fetched, rendered or played, and what went wrong with a song's own button.
  const [playing, setPlaying] = useState<{ code: string; stage: 'fetching' | 'rendering' | 'playing' } | null>(null);
  const [trouble, setTrouble] = useState<{ code: string; message: string } | null>(null);
  const audio = useRef<{ element: HTMLAudioElement; url: string } | null>(null);
  // Which press is the latest, so a song still being made when another is pressed is thrown away.
  const press = useRef(0);

  const silence = () => {
    press.current += 1;
    if (audio.current) { audio.current.element.pause(); URL.revokeObjectURL(audio.current.url); audio.current = null; }
    setPlaying(null);
  };
  useEffect(() => silence, []);

  const play = async (code: string) => {
    if (playing?.code === code) { silence(); return; }
    silence();
    const mine = press.current;
    setTrouble(null);
    try {
      setPlaying({ code, stage: 'fetching' });
      // The same request opening the song's own link makes: it needs no account and sends none.
      const page = await songsApi.get(code);
      if (press.current !== mine) return;
      // This page never opens the projects, so the store has not been given the defaults a song is read against.
      localService.setDefaults({ synthParams: DEFAULT_PARAMS, drumState: createDefaultDrumState(), effectsLoop: DEFAULT_EFFECTS_LOOP, drumFx: DEFAULT_DRUM_FX });
      const read = localService.readProjectFile(page.project);
      if (!read.ok) throw new Error(read.error);
      setPlaying({ code, stage: 'rendering' });
      await new Promise(resolve => setTimeout(resolve, 30));
      const wav = await renderProjectWav(read.project);
      if (press.current !== mine) return;
      const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
      const element = new Audio(url);
      audio.current = { element, url };
      element.onended = () => { if (press.current === mine) silence(); };
      await element.play();
      if (press.current === mine) setPlaying({ code, stage: 'playing' });
    } catch (cause) {
      if (press.current !== mine) return;
      silence();
      setTrouble({ code, message: cause instanceof Error && cause.message ? cause.message : 'The song could not be played.' });
    }
  };

  useEffect(() => {
    if (!username) { setFound({ state: 'listed', list: { author: '', songs: [] } }); return; }
    if (!accountsEnabled) { setFound({ state: 'failed', problem: UNAVAILABLE, retry: false }); return; }
    let mounted = true;
    setFound({ state: 'looking' });
    songsApi.by(username).then(
      list => { if (mounted) setFound({ state: 'listed', list }); },
      (error: unknown) => {
        if (!mounted) return;
        const status = error instanceof AccountError ? error.status : -1;
        // A server from before this page existed answers 404: the site can be ahead of it.
        if (status === 404) setFound({ state: 'failed', problem: UNAVAILABLE, retry: false });
        else if (status === 0) setFound({ state: 'failed', problem: UNREACHABLE, retry: true });
        else setFound({ state: 'failed', problem: error instanceof Error && status > 0 ? error.message : 'The songs could not be read. Try again.', retry: true });
      },
    );
    return () => { mounted = false; };
  }, [username, attempt]);

  const leave = () => { window.location.assign(window.location.pathname + window.location.search); };
  const list = found.state === 'listed' ? found.list : null;

  return (
    <div className="rack-page shared-page">
      <main className="rack-unit shared-card" aria-label="Published songs">
        <span className="shared-eyebrow">Songs published from Discobot</span>
        <h1>{list?.author || username || 'Nobody by that name'}</h1>
        {found.state === 'looking' && <p className="rack-empty" role="status">Looking for songs…</p>}
        {found.state === 'failed' && <p role="alert">{found.problem}</p>}
        {list && list.songs.length === 0 && (
          <p role="status">
            {username
              ? 'There are no published songs under this name. Either nobody has published under it, or the songs have been unpublished.'
              : 'This link does not hold a username, so there are no songs to show.'}
          </p>
        )}
        {list && list.songs.length > 0 && (
          <ul className="shared-songs" aria-label={`Songs by ${list.author}`}>
            {list.songs.map(song => (
              <li key={song.code}>
                <div className="rack-list-row song-row">
                  <a href={`${SHORT_PREFIX}${song.code}`}>
                    <span>
                      <strong>{song.title}</strong>
                      {song.updatedAt > 0 && <small>Updated {day(song.updatedAt)}</small>}
                    </span>
                  </a>
                  <button
                    className={playing?.code === song.code ? 'rack-btn go on' : 'rack-btn go'}
                    aria-label={`${playing?.code === song.code ? 'Stop' : 'Play'} ${song.title}`}
                    onClick={() => { void play(song.code); }}
                  >
                    {playing?.code !== song.code ? '▶ Play' : playing.stage === 'playing' ? '■ Stop' : playing.stage === 'fetching' ? 'Fetching…' : 'Preparing…'}
                  </button>
                </div>
                {song.description && <p className="shared-description">{song.description}</p>}
                {trouble?.code === song.code && <p role="alert">{trouble.message}</p>}
              </li>
            ))}
          </ul>
        )}
        <div className="shared-actions">
          {found.state === 'failed' && found.retry && <button className="rack-btn go" onClick={() => setAttempt(attempt + 1)}>Try Again</button>}
          <button className="rack-btn" onClick={leave}>Go to Discobot</button>
        </div>
        {list && list.songs.length > 0 && (
          <p className="rack-hint">
            These are the songs {list.author} has chosen to publish. Each is played by your own browser, and nothing is saved here unless you ask for a copy.
          </p>
        )}
      </main>
    </div>
  );
}
