import { expect, test, type Page } from '@playwright/test';

// Automation laid along the song (docs/PROJECT_AUTOMATION_PLAN.md, stage 6): in the song unit's Timeline view an
// envelope for Synth 1's cutoff is added and given points by clicking its row; the points have names, move with the
// keyboard and are undone; and in Song mode the voice is sent the envelope's values while the lane's own cutoff and
// the stored project are left alone. Not heard: sound is not verified by ear.

declare global {
  interface Window { __cutoffs: number[] }
}

const PROJECT_KEY = 'discobot_browser_project_v1';
const stored = (page: Page) => page.evaluate(key => (window.dispatchEvent(new Event('pagehide')), JSON.parse(localStorage.getItem(key) || '{}')), PROJECT_KEY);
const points = async (page: Page): Promise<Array<{ tick: number; value: number }>> => (await stored(page)).songAutomation?.[0]?.points ?? [];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
    localStorage.setItem('discobot_walkthrough_v1', 'seen');
    // Every cutoff the voice is sent, as the lanes' worklet is told of it.
    window.__cutoffs = [];
    const original = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function (this: MessagePort, message: unknown, ...rest: unknown[]) {
      // The lanes' node is sent each lane's message wrapped with its lane (LanesWorkletMessage).
      const sent = (message as { lane?: number; message?: { type?: string; params?: { filterFreq?: number } } } | null)?.message;
      if (sent?.type === 'params' && typeof sent.params?.filterFreq === 'number') window.__cutoffs.push(sent.params.filterFreq);
      return (original as (...args: unknown[]) => void).call(this, message, ...rest);
    } as typeof MessagePort.prototype.postMessage;
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeAttached();
});

test('a cutoff envelope along the song is drawn on the timeline, moved from the keyboard, undone, and sent to the voice in Song mode only', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const own = (await stored(page)).synths[0].synthParams.filter.frequency as number;

  await page.getByRole('group', { name: 'Song layout', exact: true }).getByRole('button', { name: 'Timeline', exact: true }).click();
  const timeline = page.getByRole('group', { name: 'Timeline', exact: true });
  await timeline.getByRole('button', { name: /Add Automation/ }).click();
  await page.getByRole('menuitem', { name: 'Synth 1', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Cutoff', exact: true }).click();
  const row = timeline.getByRole('group', { name: 'Automation Synth 1 Cutoff', exact: true });
  await expect(row).toBeVisible();
  await expect.poll(async () => (await stored(page)).songAutomation?.[0]?.target).toBe('lane:1:cutoff');

  // Two clicks on the row make two points, the first low and the second high, both inside the song's first bar.
  const lane = row.locator('.timeline-lane');
  await lane.click({ position: { x: 4, y: 54 } });
  await lane.click({ position: { x: 60, y: 10 } });
  const dots = row.getByRole('button', { name: /^Synth 1 Cutoff point at bar 1/ });
  await expect(dots).toHaveCount(2);
  await expect.poll(async () => (await points(page)).length).toBe(2);
  const [low, high] = await points(page);
  expect(high.tick).toBeGreaterThan(low.tick);
  expect(high.value).toBeGreaterThan(low.value);

  // The keyboard: Up raises the focused point's value, and Right moves it a sixteenth along.
  await dots.first().focus();
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => (await points(page))[0].value).toBeGreaterThan(low.value);
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await points(page))[0].tick).toBe(low.tick + 2);

  // Undo takes the keyboard's changes away together, and then the second point.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => (await points(page))[0].tick).toBe(low.tick);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(dots).toHaveCount(1);
  await expect.poll(async () => (await points(page)).length).toBe(1);
  await lane.click({ position: { x: 60, y: 10 } });
  await expect(dots).toHaveCount(2);

  // In Scene mode the envelope is ignored. In Song mode the voice is sent its values, and the lane's own cutoff is left alone.
  const synth = page.getByRole('region', { name: 'Synth 1 module', exact: true });
  await synth.getByRole('button', { name: 'Piano Roll', exact: true }).click();
  await synth.getByRole('button', { name: 'C3 step 1', exact: true }).click();
  await page.getByLabel('Step 1 note length', { exact: true }).first().selectOption('16');
  await page.getByRole('group', { name: 'Play mode', exact: true }).getByRole('button', { name: 'Song', exact: true }).click();
  await page.evaluate(() => { window.__cutoffs = []; });
  await page.getByRole('button', { name: /Play All/ }).click();
  const sent = () => page.evaluate(() => [...new Set(window.__cutoffs)]);
  await expect.poll(async () => (await sent()).length, { timeout: 15_000 }).toBeGreaterThan(3);
  const heard = await sent();
  expect(Math.max(...heard) / Math.min(...heard), 'the envelope sweeps the cutoff').toBeGreaterThan(2);
  await page.getByRole('button', { name: /Stop All/ }).click();
  expect((await stored(page)).synths[0].synthParams.filter.frequency, 'the lane\'s own cutoff was never changed').toBe(own);

  // Removing an envelope that has points asks first.
  await row.getByRole('button', { name: 'Remove Synth 1 Cutoff automation', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(row).toHaveCount(0);
  await expect.poll(async () => (await stored(page)).songAutomation).toBeUndefined();
  expect(errors).toEqual([]);
});
