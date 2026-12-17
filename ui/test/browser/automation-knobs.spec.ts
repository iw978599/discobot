import { expect, test, type Page } from '@playwright/test';

// Knobs that follow the automation (docs/PROJECT_AUTOMATION_PLAN.md, stage 4): while the song plays, an automated lane
// parameter's knob shows the value its step plays, and goes back to the sound's own setting on Stop. The sound and the
// stored project are not changed by it. Not heard: sound is not verified by ear.

const PROJECT_KEY = 'discobot_browser_project_v1';
const stored = (page: Page) => page.evaluate(key => (window.dispatchEvent(new Event('pagehide')), JSON.parse(localStorage.getItem(key) || '{}')), PROJECT_KEY);
const lane = (page: Page) => page.getByRole('region', { name: 'Synth 1 module', exact: true });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
    localStorage.setItem('discobot_walkthrough_v1', 'seen');
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeAttached();
});

test('an automated knob shows the value its step plays while playing, and its own setting again when stopped', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  // The knob's own setting in the middle of its range: a new lane's cutoff starts at the top, which a step below draws.
  const knob = lane(page).getByLabel('Synth 1 cutoff value', { exact: true });
  await knob.fill('1000');
  await knob.press('Enter');
  await expect.poll(async () => (await stored(page)).synths[0].synthParams.filter.frequency).toBe(1000);
  await lane(page).getByLabel('Synth 1 automation parameter', { exact: true }).selectOption('cutoff');
  // The first half of the bar at the top of the range, the second half at the bottom.
  for (let step = 1; step <= 16; step += 1) {
    await lane(page).getByRole('slider', { name: `Cutoff automation, step ${step}`, exact: true }).focus();
    await page.keyboard.press(step <= 8 ? 'End' : 'Home');
  }
  await expect.poll(async () => (await stored(page)).synths[0].pattern.automation?.cutoff?.filter((value: number | null) => value !== null).length).toBe(16);
  const before = (await stored(page)).synths[0].synthParams.filter.frequency;

  const own = await knob.inputValue();
  expect(['20', '20.0k']).not.toContain(own);

  // A lane's audio is made when it first sounds, so it is given a note a whole bar long.
  await lane(page).getByRole('button', { name: 'Piano Roll', exact: true }).click();
  await lane(page).getByRole('button', { name: 'C3 step 1', exact: true }).click();
  await page.getByLabel('Step 1 note length', { exact: true }).first().selectOption('16');
  await page.getByRole('button', { name: /Play All/ }).click();
  const seen = new Set<string>();
  await expect.poll(async () => { seen.add(await knob.inputValue()); return [...seen].filter(value => ['20', '20.0k'].includes(value)).length; }, { timeout: 15_000, intervals: [50] }).toBe(2);
  await page.getByRole('button', { name: /Stop All/ }).click();
  await expect(knob).toHaveValue(own);
  expect((await stored(page)).synths[0].synthParams.filter.frequency, 'the sound itself was never changed').toBe(before);
  expect(errors).toEqual([]);
});
