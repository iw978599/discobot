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
//   up shows even where nothing counts its gaps;
// - `longTaskMs`, how long the page's own thread was held by tasks over 50 ms (Chrome's long tasks),
//   which tells a busy page from a busy audio thread.

const MEASURE_MS = 20_000;
const WARM_UP_MS = 3_000;
const ROUNDS = 3;
// GitHub's machine has processor to spare and almost never runs late (two gaps in sixteen takes, the
// first time; with three busy workers Fracture Line fell behind on every block). Workers that keep busy take that spare away, the same for every condition, so that
// a difference between conditions shows. It is a laptop with other work on, not the owner's.
const BUSY_WORKERS = 2;

declare global {
  interface Window { __contexts: AudioContext[]; __longTaskMs: number }
}

interface Reading { supported: boolean; underruns: number; gap: number; audio: number; wall: number; longTask: number }
interface Result { condition: string; round: number; underruns: number | null; gapMs: number | null; driftMs: number; longTaskMs: number }

const guestAddress = (baseURL: string) => `http://127.0.0.1:${Number(new URL(baseURL).port) + 1000}/__guest?input=1`;

test.skip(!process.env.AUDIO_LOAD, 'a measurement, run only when asked for');
test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'measured at one width');
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
    localStorage.setItem('discobot_walkthrough_v1', 'seen');
    // Keep the app's context, to read its stats. It is still a real AudioContext.
    window.__contexts = [];
    window.__longTaskMs = 0;
    new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__longTaskMs += entry.duration; }).observe({ type: 'longtask', buffered: true });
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
  return { supported: !!stats, underruns: stats?.underrunEvents ?? 0, gap: stats?.underrunDuration ?? 0, audio: context?.currentTime ?? 0, wall: performance.now() / 1000, longTask: window.__longTaskMs };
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
      longTaskMs: Math.round(to.longTask - from.longTask),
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

const setSwitch = async (page: Page, name: string, on: boolean) => {
  const toggle = page.getByRole('switch', { name, exact: true });
  if ((await toggle.getAttribute('aria-checked')) !== String(on)) await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', String(on));
};
const setEffects = (page: Page, on: boolean) => setSwitch(page, 'Effects loop enabled', on);
const roomReverb = (page: Page) => page.getByLabel('Reverb kind', { exact: true }).selectOption('room');
// The same silence by another road: the loop left on and each of its five effects switched off.
const eachEffectOff = async (page: Page) => {
  for (const name of ['Drive', 'Phaser', 'Delay', 'Chorus', 'Reverb']) await setSwitch(page, `${name} enabled`, false);
};

// The example guest stands in for Axis Stack (another site, which a test never loads): it takes the
// kit and plays it back unchanged, so the drums make the same trip out to a frame and back.
const addGuest = async (page: Page, testInfo: TestInfo, voiceLabel: 'Drums' | 'None') => {
  await page.getByRole('button', { name: 'Project ▾', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Add Guest Instrument', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a guest instrument', exact: true });
  await dialog.getByLabel('Address of the instrument\'s page', { exact: true }).fill(guestAddress(String(testInfo.project.use.baseURL)));
  await dialog.getByRole('button', { name: 'Add Guest', exact: true }).click();
  const unit = page.getByRole('region', { name: /^Guest instrument / }).and(page.locator('[data-status="ready"]'));
  await expect(unit).toHaveCount(1, { timeout: 20_000 });
  const voice = unit.frameLocator('iframe').getByLabel('Voice', { exact: true });
  await expect(voice.locator('option', { hasText: 'Drums' })).not.toHaveCount(0);
  await voice.selectOption({ label: voiceLabel });
};
const mute = (page: Page, lane: number) => page.getByRole('button', { name: `Mute Synth ${lane}`, exact: true }).click();

// Each condition on a page of its own, so nothing one leaves behind is counted against the next, and
// its rounds one after another on that page, so a page that gets slower as it plays shows as rounds
// that climb.
const CONDITIONS: Array<{ name: string; song: string; scene: string; set: (page: Page, testInfo: TestInfo) => Promise<void> }> = [
  { name: 'fracture: guest holds the drums', song: 'Fracture Line', scene: 'Drop', set: (page, info) => addGuest(page, info, 'Drums') },
  { name: 'fracture: guest present, drums in the mix', song: 'Fracture Line', scene: 'Drop', set: (page, info) => addGuest(page, info, 'None') },
  { name: 'fracture: no guest', song: 'Fracture Line', scene: 'Drop', set: async () => {} },
  { name: 'fracture: no guest, effects off', song: 'Fracture Line', scene: 'Drop', set: page => setEffects(page, false) },
  { name: 'fracture: no guest, loop on, each effect off', song: 'Fracture Line', scene: 'Drop', set: eachEffectOff },
  // Which effect: its reverb is a Hall (feedback loops of native nodes), and so is its aux B.
  { name: 'fracture: no guest, reverb a Room', song: 'Fracture Line', scene: 'Drop', set: roomReverb },
  { name: 'fracture: no guest, reverb a Room, effects off', song: 'Fracture Line', scene: 'Drop', set: async page => { await roomReverb(page); await setEffects(page, false); } },
  { name: 'fracture: no guest, only the delay off', song: 'Fracture Line', scene: 'Drop', set: page => setSwitch(page, 'Delay enabled', false) },
  { name: 'fracture: no guest, only the reverb off', song: 'Fracture Line', scene: 'Drop', set: page => setSwitch(page, 'Reverb enabled', false) },
  { name: 'edge: as it is', song: 'Edge of the Room', scene: 'Stabs', set: async () => {} },
  { name: 'edge: Surge lanes muted', song: 'Edge of the Room', scene: 'Stabs', set: async page => { await mute(page, 1); await mute(page, 2); } },
  { name: 'edge: effects off', song: 'Edge of the Room', scene: 'Stabs', set: page => setEffects(page, false) },
];

for (const condition of CONDITIONS) {
  test(condition.name, async ({ page }, testInfo) => {
    test.setTimeout(5 * 60_000);
    const { measure, save } = measurer(page, testInfo);
    await openSong(page, condition.song, condition.scene);
    await condition.set(page, testInfo);
    for (let round = 1; round <= ROUNDS; round++) await measure(condition.name, round);
    await save(condition.name.replace(/[^a-z]+/g, '-'));
  });
}
