import { expect, test, type Page } from '@playwright/test';

// The shared effects' automation (docs/PROJECT_AUTOMATION_PLAN.md, stage 1): a value drawn on a step of
// the effects unit's row is kept on the scene, undone and kept over a reload; playing hands it to the
// engine's own parameters when the step is heard and Stop puts the project's setting back, while the
// effect's own setting is never changed. Not heard: sound is not verified by ear.

declare global {
  interface Window { __targets: Array<{ value: number; at: number }> }
}

const PROJECT_KEY = 'discobot_browser_project_v1';
const stored = (page: Page) => page.evaluate(key => (window.dispatchEvent(new Event('pagehide')), JSON.parse(localStorage.getItem(key) || '{}')), PROJECT_KEY);
const delayMix = async (page: Page): Promise<Array<number | null> | null> => (await stored(page)).scenes?.[0]?.fxAutomation?.['delay.mix'] ?? null;
const set = (list: Array<number | null> | null) => (list ?? []).flatMap((value, index) => (value === null ? [] : [index + 1]));

const effects = (page: Page) => page.locator('.effects-unit');
const cell = (page: Page, step: number) => effects(page).getByRole('slider', { name: `Delay mix automation, step ${step}`, exact: true });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
    localStorage.setItem('discobot_walkthrough_v1', 'seen');
    // Every move of an audio parameter to a value at a time, as the engine makes it (`glide`).
    window.__targets = [];
    const original = AudioParam.prototype.setTargetAtTime;
    AudioParam.prototype.setTargetAtTime = function (value: number, at: number, timeConstant: number) {
      window.__targets.push({ value, at });
      return original.call(this, value, at, timeConstant);
    };
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeAttached();
  await effects(page).getByLabel('Effects automation parameter', { exact: true }).selectOption('delay.mix');
});

test('a delay mix drawn on a step is stored on the scene, undone, kept over a reload, heard as the engine\'s parameter and put back on Stop', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await expect(effects(page).getByRole('slider', { name: /^Delay mix automation, step/ })).toHaveCount(16);
  const own = (await stored(page)).effectsLoop.delay.mix as number;

  // One step up from where the project has the mix, drawn from the keyboard, is kept on the scene.
  await cell(page, 5).focus();
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => set(await delayMix(page))).toEqual([5]);
  const drawn = (await delayMix(page))![4] as number;
  expect(drawn).toBeCloseTo(own + 0.05, 5);
  expect((await stored(page)).effectsLoop.delay.mix, 'the effect\'s own mix is left alone').toBe(own);

  // One Undo takes it away, and nothing is left stored.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => delayMix(page)).toBeNull();
  await cell(page, 5).focus();
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => set(await delayMix(page))).toEqual([5]);

  // It survives a reload.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeAttached();
  await effects(page).getByLabel('Effects automation parameter', { exact: true }).selectOption('delay.mix');
  await expect.poll(async () => set(await delayMix(page))).toEqual([5]);
  await expect(cell(page, 5)).toHaveAttribute('aria-valuenow', String(drawn));

  // Playing hands the step's value to the engine, and the steps without one the project's own; Stop puts the project's back.
  const near = (value: number) => (target: { value: number }) => Math.abs(target.value - value) < 1e-6;
  // The effects' buses are made when the first sound reaches them, so there is a kick to hear.
  await page.getByRole('button', { name: 'Kick step 1', exact: true }).click();
  await page.getByRole('button', { name: /Play All/ }).click();
  await expect.poll(() => page.evaluate(() => window.__targets.length)).toBeGreaterThan(0);
  await expect.poll(async () => (await page.evaluate(() => window.__targets)).some(near(drawn)), { timeout: 15_000 }).toBe(true);
  await page.getByRole('button', { name: /Stop All/ }).click();
  // Stop reaches the engine when React has run the transport's effect, a moment after the click.
  await expect.poll(async () => {
    const targets = await page.evaluate(() => window.__targets);
    return targets.slice(targets.map(near(drawn)).lastIndexOf(true) + 1).some(near(own));
  }, { message: 'the project\'s own mix is moved back to' }).toBe(true);
  expect((await stored(page)).effectsLoop.delay.mix, 'playing never changes the effect\'s own mix').toBe(own);

  // Clear takes the whole knob's automation away.
  await effects(page).getByRole('button', { name: 'Clear this automation', exact: true }).click();
  await expect.poll(() => delayMix(page)).toBeNull();
  expect(errors).toEqual([]);
});
