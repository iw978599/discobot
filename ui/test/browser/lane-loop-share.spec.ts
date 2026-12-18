import { expect, test, type Page } from '@playwright/test';

// A lane's loop (steps that are not a whole bar) and a part shared between scenes (roadmap features 4;
// docs/agents/editing.md). Not heard: sound is not verified by ear.

const stored = (page: Page) => page.evaluate(() => (window.dispatchEvent(new Event('pagehide')), JSON.parse(localStorage.getItem('discobot_browser_project_v1') || '{}')));

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
    localStorage.setItem('discobot_walkthrough_v1', 'seen');
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeVisible();
});

test('a lane loops after the steps it is given, kept and given back, and emptied plays all of them', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const loop = page.getByLabel('Synth 1 loop length', { exact: true });
  await expect(loop).toHaveValue('');
  await loop.fill('12');
  await loop.press('Enter');
  await expect.poll(async () => (await stored(page)).synths[0].pattern.loop).toBe(12);
  // A loop as long as the lane is no loop.
  await loop.fill('16');
  await loop.press('Enter');
  await expect.poll(async () => 'loop' in (await stored(page)).synths[0].pattern).toBe(false);
  await loop.fill('6');
  await loop.press('Enter');
  await page.reload();
  await expect(page.getByLabel('Synth 1 loop length', { exact: true })).toHaveValue('6');
  await page.getByLabel('Synth 1 loop length', { exact: true }).fill('');
  await page.getByLabel('Synth 1 loop length', { exact: true }).press('Enter');
  await expect.poll(async () => 'loop' in (await stored(page)).synths[0].pattern).toBe(false);
  expect(errors).toEqual([]);
});

test('a lane\'s part is shared with another scene: an edit in one is made in the other, until sharing stops', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const lane = page.getByRole('region', { name: 'Synth 1 module', exact: true });
  const share = lane.getByRole('button', { name: /^Share Synth 1's part/ });
  await lane.getByRole('button', { name: 'Piano Roll', exact: true }).click();
  await lane.getByRole('button', { name: 'C3 step 1', exact: true }).click();
  await page.getByRole('button', { name: '+ Empty', exact: true }).click();
  await expect.poll(async () => (await stored(page)).scenes?.length).toBe(2);

  // Scene 2 shares its (empty) part with Scene 1, which takes it in place of its own.
  await share.click();
  await page.getByRole('menuitem', { name: 'Scene 1', exact: true }).click();
  await expect(share).toHaveText(/Shared ×2/);
  await expect.poll(async () => (await stored(page)).scenes[0].lanes[1][0].active).toBe(false);

  // A note here reaches Scene 1 too.
  await lane.getByRole('button', { name: 'D3 step 3', exact: true }).click();
  await expect.poll(async () => (await stored(page)).scenes[0].lanes[1][2]?.note).toBe('D3');

  // Stopped, each keeps a copy of its own.
  await share.click();
  await page.getByRole('menuitem', { name: 'Stop sharing', exact: true }).click();
  await expect(share).toHaveText(/^Share/);
  await expect.poll(async () => (await stored(page)).scenes.every((scene: any) => !scene.links)).toBe(true);
  await lane.getByRole('button', { name: 'E3 step 5', exact: true }).click();
  await expect.poll(async () => (await stored(page)).scenes[1].lanes[1][4]?.note).toBe('E3');
  expect((await stored(page)).scenes[0].lanes[1][4]?.active ?? false).toBe(false);
  expect(errors).toEqual([]);
});
