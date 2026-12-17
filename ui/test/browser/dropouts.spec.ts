import { expect, test, type Page } from '@playwright/test';

// Dropouts on the mixer: the browser's own count of gaps in the audio (`services/audioHealth.ts`).
// The count is the browser's, so these tests stand in for it on the context, and set what it says.

declare global {
  interface Window { __stats: { underrunEvents: number; underrunDuration: number; totalDuration: number } }
}

const mixer = (page: Page) => page.getByRole('region', { name: 'Mixer module', exact: true });
const count = (page: Page) => mixer(page).getByLabel('Mixer dropouts count', { exact: true });
const say = (page: Page, underrunEvents: number, underrunDuration: number, totalDuration: number) =>
  page.evaluate(stats => { window.__stats = stats; }, { underrunEvents, underrunDuration, totalDuration });

const open = async (page: Page, phone: boolean) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeVisible();
  if (phone) await page.getByRole('navigation', { name: 'Rack units', exact: true }).getByRole('button', { name: 'Show Mixer', exact: true }).click();
  await mixer(page).getByRole('group', { name: 'Mixer main', exact: true }).scrollIntoViewIfNeeded();
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
    localStorage.setItem('discobot_walkthrough_v1', 'seen');
  });
});

test('the mixer counts the gaps the browser says it played, from when Clear was pressed', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.__stats = { underrunEvents: 0, underrunDuration: 0, totalDuration: 0 };
    Object.defineProperty(AudioContext.prototype, 'playbackStats', { configurable: true, get: () => window.__stats });
  });
  await open(page, testInfo.project.name === 'mobile-chromium');
  // Before the audio has started there is nothing to count, and looking starts nothing.
  await expect(count(page)).toHaveText('0');
  await expect(mixer(page).getByText('Gaps: none', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /Play All/ }).click();
  await say(page, 3, 0.012, 5);
  await expect(count(page)).toHaveText('3');
  await expect(count(page)).toHaveAttribute('data-dropouts', 'some');
  await expect(mixer(page).getByText('Gaps: 12 ms', { exact: true })).toBeVisible();

  await mixer(page).getByRole('button', { name: 'Mixer clear dropouts', exact: true }).click();
  await expect(count(page)).toHaveText('0');
  await expect(count(page)).not.toHaveAttribute('data-dropouts', /.*/);
  await say(page, 5, 0.02, 9);
  await expect(count(page)).toHaveText('2');
  await expect(mixer(page).getByText('Gaps: 8 ms', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /Stop All/ }).click();
  expect(errors).toEqual([]);
});

test('a browser that does not count shows no dropouts at all', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    delete (AudioContext.prototype as { playbackStats?: unknown }).playbackStats;
  });
  await open(page, testInfo.project.name === 'mobile-chromium');
  await expect(mixer(page).getByRole('img', { name: 'Mixer main: the wave as it sounds now', exact: true })).toBeVisible();
  await expect(mixer(page).getByRole('group', { name: 'Mixer dropouts', exact: true })).toHaveCount(0);
});
