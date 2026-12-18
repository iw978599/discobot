import { useEffect, useState } from 'react';
import { AccountError, MAX_DESCRIPTION, songsApi, type PublishedSong } from '../services/account';
import Toggle from '../components/Toggle';

const NOT_YET = 'The song server has not been updated for this yet, so it cannot be changed. It will work once the server is.';
const problemOf = (cause: unknown) => (cause instanceof AccountError && cause.status === 404 ? NOT_YET : cause instanceof Error ? cause.message : 'Something went wrong. Try again.');

// A signed-in person's own published songs: the order of their page, which are on it, and what each
// is said to be. `reload` changes when a song has been published or removed elsewhere in the dialog.
export default function PublishedSongs({ reload }: { reload: number }) {
  const [songs, setSongs] = useState<PublishedSong[] | null>(null);
  const [words, setWords] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState('');

  useEffect(() => {
    let mounted = true;
    songsApi.mine().then(
      list => { if (mounted) { setSongs(list); setWords(Object.fromEntries(list.map(song => [song.code, song.description]))); } },
      () => { if (mounted) setSongs([]); },
    );
    return () => { mounted = false; };
  }, [reload]);

  const act = async (work: () => Promise<void>, done = '') => {
    setBusy(true); setProblem(''); setSaved('');
    try { await work(); setSaved(done); } catch (cause) { setProblem(problemOf(cause)); } finally { setBusy(false); }
  };
  const move = (index: number, by: -1 | 1) => act(async () => {
    if (!songs) return;
    const next = songs.slice();
    [next[index], next[index + by]] = [next[index + by], next[index]];
    await songsApi.order(next.map(song => song.code));
    setSongs(next);
  }, 'The order of your page is saved.');
  const setListed = (song: PublishedSong, listed: boolean) => act(async () => {
    await songsApi.settings(song.code, { listed });
    setSongs(current => current && current.map(entry => (entry.code === song.code ? { ...entry, listed } : entry)));
  }, listed ? `${song.title} is on your page.` : `${song.title} is off your page. Its link still works.`);
  const saveWords = (song: PublishedSong) => act(async () => {
    const description = (words[song.code] ?? '').trim();
    await songsApi.settings(song.code, { description });
    setSongs(current => current && current.map(entry => (entry.code === song.code ? { ...entry, description } : entry)));
    setWords(current => ({ ...current, [song.code]: description }));
  }, `The description of ${song.title} is saved.`);

  if (!songs || songs.length === 0) return null;
  return (
    <section className="song-settings" aria-label="Your published songs">
      <h3>Your published songs</h3>
      <p className="rack-empty">Your page lists these in this order. A song left off your page still opens from its link.</p>
      {songs.map((song, index) => (
        <div key={song.code} className="song-setting">
          <div className="rack-list-row">
            <span><strong>{song.title}</strong></span>
            <button className="rack-btn" disabled={busy || index === 0} aria-label={`Move ${song.title} up`} onClick={() => { void move(index, -1); }}>Up</button>
            <button className="rack-btn" disabled={busy || index === songs.length - 1} aria-label={`Move ${song.title} down`} onClick={() => { void move(index, 1); }}>Down</button>
            <Toggle label={`${song.title} on my page`} checked={song.listed} disabled={busy} onChange={listed => { void setListed(song, listed); }}>On My Page</Toggle>
          </div>
          <textarea
            aria-label={`Description of ${song.title}`}
            rows={2}
            maxLength={MAX_DESCRIPTION}
            value={words[song.code] ?? ''}
            onChange={event => setWords(current => ({ ...current, [song.code]: event.target.value }))}
          />
          <div className="rack-dialog-actions start">
            <button className="rack-btn" disabled={busy || (words[song.code] ?? '').trim() === song.description} onClick={() => { void saveWords(song); }}>Save description of {song.title}</button>
          </div>
        </div>
      ))}
      {saved && <p role="status">{saved}</p>}
      {problem && <p role="alert">{problem}</p>}
    </section>
  );
}
