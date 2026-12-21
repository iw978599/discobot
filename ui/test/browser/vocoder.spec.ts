import { expect, test, type Page } from '@playwright/test';

// The Vocoder engine: typed words become a recording made in the browser by the bundled voice, which the lane sings.

const PROJECT_KEY = 'discobot_browser_project_v1';
const stored = (page: Page) => page.evaluate(key => (window.dispatchEvent(new Event('pagehide')), JSON.parse(localStorage.getItem(key) || '{}')), PROJECT_KEY);
const sound = async (page: Page) => (await stored(page)).synths[0].synthParams;

test('typed words are spoken in the browser, kept as a sample and sung by the lane, and the engine is left as it was found', async ({ page, baseURL }) => {
  const errors: string[] = [], asked: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => asked.push(request.url()));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
    localStorage.setItem('discobot_walkthrough_v1', 'seen');
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeVisible();
  await expect.poll(async () => (await stored(page)).synths?.length).toBe(3);
  const synth = page.locator('.synth-controls-panel').first();
  await page.getByRole('tab', { name: 'Sound', exact: true }).first().click();
  await page.getByRole('tab', { name: 'Osc', exact: true }).first().click();
  const engine = synth.getByLabel('Synth engine', { exact: true });
  await engine.selectOption('vocoder');
  await expect.poll(async () => { const now = await sound(page); return [now.engine, now.sample.vocode, now.oscillator.type]; }).toEqual(['sample', 'phrase', 'sawtooth']);
  await expect(synth.getByLabel('Oscillator waveform', { exact: true })).toBeEnabled();
  const note = synth.locator('.vocoder-note'), speak = synth.getByRole('button', { name: 'Speak', exact: true });
  await expect(note).toContainText('Type some words');
  await expect(speak).toBeDisabled();
  expect(asked.some(url => url.includes('/speech/')), 'the voice is not fetched until it is asked for').toBe(false);

  await synth.getByLabel('Words to say', { exact: true }).fill('Hello robot');
  await speak.click();
  await expect(note).toContainText('Ready', { timeout: 20_000 });
  await expect(synth.getByLabel('Recording for the words', { exact: true }).locator('option:checked')).toHaveText('Hello robot');
  expect((await sound(page)).sample.id).toMatch(/^[0-9a-f-]{36}$/);
  expect(asked.filter(url => url.startsWith('http') && new URL(url).origin !== new URL(baseURL!).origin), 'nothing typed leaves the browser').toEqual([]);
  // It is a recording with speech in it, two words long.
  const seconds = await page.evaluate(async () => {
    const open = indexedDB.open('discobot-samples');
    const database = await new Promise<IDBDatabase>((resolve, reject) => { open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error); });
    const all = database.transaction('samples').objectStore('samples').getAll();
    const [record] = await new Promise<Array<{ data: ArrayBuffer }>>(resolve => { all.onsuccess = () => resolve(all.result); });
    database.close();
    const buffer = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(record.data);
    return Math.max(...buffer.getChannelData(0)) > 0.3 ? buffer.duration : 0;
  });
  expect(seconds).toBeGreaterThan(0.6);
  expect(seconds).toBeLessThan(3);

  await synth.getByLabel('What each note says', { exact: true }).selectOption('word');
  await expect.poll(async () => (await sound(page)).sample.vocode).toBe('word');
  await engine.selectOption('sample');
  await expect.poll(async () => { const now = await sound(page); return [now.engine, 'vocode' in now.sample]; }).toEqual(['sample', false]);
  expect(errors).toEqual([]);
});
