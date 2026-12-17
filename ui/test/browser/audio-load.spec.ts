import { expect, test, type Page, type TestInfo } from '@playwright/test';

// Measures, and checks nothing: how often live playback runs late (the gaps a person hears as
// crackle) while a sample song plays, under conditions that change one thing at a time. Skipped
// unless AUDIO_LOAD is set, which ci.yml does only for a pull request whose branch name contains
// `audio-load`. Each line it prints starts with AUDIO-LOAD, and the whole set is kept as
// audio-load.json in that run's test results. GitHub's machine is not the owner's: compare the
// conditions with each other, never these numbers with what the owner's mixer says.
//
// Two measures for each condition, over MEASURE_MS after a warm-up:
// - `underruns` and `gapMs`, from the browser's own count (`AudioContext.playbackStats`), where it
//   has one; null where it does not;
// - `driftMs`, how far the audio clock fell behind the wall clock, which a context that cannot keep
//   up shows even where nothing counts its gaps.

const MEASURE_MS = 20_000;
const WARM_UP_MS = 3_000;
const ROUNDS = 3;
// GitHub's machine has processor to spare and almost never runs late (two gaps in sixteen takes, the
// first time). Workers that keep busy take that spare away, the same for every condition, so that
// a difference between conditions shows. It is a laptop with other work on, not the owner's.
const BUSY_WORKERS = 3;

declare global {
  interface Window { __contexts: AudioContext[] }
}

interface Reading { supported: boolean; underruns: number; gap: number; audio: number; wall: number }
interface Result { condition: string; round: number; underruns: number | null; gapMs: number | null; driftMs: number }

const guestAddress = (baseURL: string) => `http://127.0.0.1:${Number(new URL(baseURL).port) + 1000}/__guest?input=1`;

test.skip(!process.env.AUDIO_LOAD, 'a measurement, run only when asked for');
test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'measured at one width');
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
    localStorage.setItem('discobot_walkthrough_v1', 'seen');
    // Keep the app's context, to read its stats. It is still a real AudioContext.
    window.__contexts = [];
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) { super(options); window.__contexts.push(this); }
    };
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeVisible();
  await page.evaluate(count => {
    for (let index = 0; index < count; index++) new Worker(URL.createObjectURL(new Blob(['let x = 0; for (;;) x = (x + 1) % 1e9;'], { type: 'text/javascript' })));
  }, BUSY_WORKERS);
});

const read = (page: Page) => page.evaluate((): Reading => {
  const context = window.__contexts.find(entry => entry.state === 'running') ?? window.__contexts[0];
  const stats = (context as unknown as { playbackStats?: { underrunEvents: number; underrunDuration: number } } | undefined)?.playbackStats;
  return { supported: !!stats, underruns: stats?.underrunEvents ?? 0, gap: stats?.underrunDuration ?? 0, audio: context?.currentTime ?? 0, wall: performance.now() / 1000 };
});

const openSong = async (page: Page, song: string, scene: string) => {
  const offer = page.getByRole('region', { name: 'Starting points', exact: true });
  await offer.getByRole('button', { name: 'A song to hear', exact: true }).click();
  await page.getByRole('menu', { name: 'A song to hear', exact: true }).getByRole('menuitem').filter({ hasText: song }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('discobot_browser_project_v1') || '{}').name)).toBe(song);
  await page.getByRole('group', { name: 'Play mode', exact: true }).getByRole('button', { name: 'Scene', exact: true }).click();
  await page.getByRole('button', { name: `Scene: ${scene}`, exact: true }).click();
};

const measurer = (page: Page, testInfo: TestInfo) => {
  const results: Result[] = [];
  const measure = async (condition: string, round: number) => {
    await page.getByRole('button', { name: /Play All/ }).click();
    await page.waitForTimeout(WARM_UP_MS);
    const from = await read(page);
    await page.waitForTimeout(MEASURE_MS);
    const to = await read(page);
    await page.getByRole('button', { name: /Stop All/ }).click();
    await page.waitForTimeout(500);
    const result: Result = {
      condition, round,
      underruns: to.supported ? to.underruns - from.underruns : null,
      gapMs: to.supported ? Math.round((to.gap - from.gap) * 1000) : null,
      driftMs: Math.round(((to.wall - from.wall) - (to.audio - from.audio)) * 1000),
    };
    console.log(`AUDIO-LOAD ${JSON.stringify(result)}`);
    results.push(result);
  };
  const save = async (name: string) => {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(testInfo.outputPath(`audio-load-${name}.json`), JSON.stringify(results, null, 1));
  };
  return { measure, save };
};

const effects = (page: Page) => page.getByRole('switch', { name: 'Effects loop enabled', exact: true });
const setEffects = async (page: Page, on: boolean) => {
  if ((await effects(page).getAttribute('aria-checked')) !== String(on)) await effects(page).click();
  await expect(effects(page)).toHaveAttribute('aria-checked', String(on));
};

test('Fracture Line\'s Drop: a guest holding the drums, the drums in the mix, the effects off, no guest', async ({ page }, testInfo) => {
  test.setTimeout(15 * 60_000);
  const { measure, save } = measurer(page, testInfo);
  await openSong(page, 'Fracture Line', 'Drop');

  // The example guest stands in for Axis Stack (another site, which a test never loads): it takes
  // the kit and plays it back unchanged, so the drums make the same trip out to a frame and back.
  await page.getByRole('button', { name: 'Project ▾', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Add Guest Instrument', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a guest instrument', exact: true });
  await dialog.getByLabel('Address of the instrument\'s page', { exact: true }).fill(guestAddress(String(testInfo.project.use.baseURL)));
  await dialog.getByRole('button', { name: 'Add Guest', exact: true }).click();
  const unit = page.getByRole('region', { name: /^Guest instrument / }).and(page.locator('[data-status="ready"]'));
  await expect(unit).toHaveCount(1, { timeout: 20_000 });
  const voice = unit.frameLocator('iframe').getByLabel('Voice', { exact: true });
  await expect(voice.locator('option', { hasText: 'Drums' })).not.toHaveCount(0);
  const hand = (label: string) => voice.selectOption({ label });

  for (let round = 1; round <= ROUNDS; round++) {
    await hand('Drums');
    await measure('fracture: guest holds the drums', round);
    await hand('None');
    await measure('fracture: guest present, drums in the mix', round);
    await hand('Drums');
    await setEffects(page, false);
    await measure('fracture: guest holds the drums, effects off', round);
    await setEffects(page, true);
  }
  await hand('None');
  await unit.getByRole('button', { name: 'Remove', exact: true }).click();
  await unit.getByRole('button', { name: 'Remove It', exact: true }).click();
  for (let round = 1; round <= ROUNDS; round++) {
    await measure('fracture: no guest', round);
    await setEffects(page, false);
    await measure('fracture: no guest, effects off', round);
    await setEffects(page, true);
  }
  await save('fracture-line');
});

test('Edge of the Room\'s Stabs: as it is, the Surge lanes muted, the effects off', async ({ page }, testInfo) => {
  test.setTimeout(15 * 60_000);
  const { measure, save } = measurer(page, testInfo);
  await openSong(page, 'Edge of the Room', 'Stabs');
  const mute = (lane: number) => page.getByRole('button', { name: `Mute Synth ${lane}`, exact: true }).click();

  for (let round = 1; round <= ROUNDS; round++) {
    await measure('edge: as it is', round);
    await mute(1); await mute(2);
    await measure('edge: Surge lanes muted', round);
    await mute(1); await mute(2);
    await setEffects(page, false);
    await measure('edge: effects off', round);
    await setEffects(page, true);
  }
  await save('edge-of-the-room');
});
