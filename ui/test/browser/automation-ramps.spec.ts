import { expect, test, type Page } from '@playwright/test';

// Ramps between steps (docs/PROJECT_AUTOMATION_PLAN.md, stage 2): each automated parameter has a Ramp switch beside its
// row, kept beside its automation and undone with it; playing a ramped lane parameter sends the voice values between
// the steps' own, and a ramped effects knob moves the engine's parameter through them. Not heard: sound is not
// verified by ear.

declare global {
  interface Window { __params: Array<{ lane: number; params: Record<string, number>; time?: number }>; __targets: Array<{ value: number; at: number }> }
}

const PROJECT_KEY = 'discobot_browser_project_v1';
const stored = (page: Page) => page.evaluate(key => (window.dispatchEvent(new Event('pagehide')), JSON.parse(localStorage.getItem(key) || '{}')), PROJECT_KEY);

const lane = (page: Page) => page.getByRole('region', { name: 'Synth 1 module', exact: true });
const effects = (page: Page) => page.locator('.effects-unit');
const cutoffCell = (page: Page, step: number) => lane(page).getByRole('slider', { name: `Cutoff automation, step ${step}`, exact: true });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
    localStorage.setItem('discobot_walkthrough_v1', 'seen');
    window.__params = [];
    window.__targets = [];
    // What the lanes processor is sent (`{ lane, message }`), and every move of an audio parameter to a value at a time.
    const Original = window.AudioWorkletNode;
    window.AudioWorkletNode = class extends Original {
      constructor(context: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
        super(context, name, options);
        const post = this.port.postMessage.bind(this.port);
        this.port.postMessage = (message: any) => {
          if (typeof message?.lane === 'number' && message.message?.type === 'params') window.__params.push({ lane: message.lane, params: message.message.params, time: message.message.time });
          post(message);
        };
      }
    };
    const setTarget = AudioParam.prototype.setTargetAtTime;
    AudioParam.prototype.setTargetAtTime = function (value: number, at: number, timeConstant: number) {
      window.__targets.push({ value, at });
      return setTarget.call(this, value, at, timeConstant);
    };
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeAttached();
});

test('a lane\'s ramp is a switch beside its row, kept with the automation, undone, and sends the voice values between the steps', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await lane(page).getByLabel('Synth 1 automation parameter', { exact: true }).selectOption('cutoff');
  const ramp = lane(page).getByRole('switch', { name: 'Synth 1 Cutoff automation ramp', exact: true });
  await expect(ramp).toHaveAttribute('aria-checked', 'false');

  // A low value on step 1 and a high one on step 5, from the keyboard.
  await cutoffCell(page, 1).focus();
  await page.keyboard.press('Home');
  await cutoffCell(page, 5).focus();
  await page.keyboard.press('End');
  await expect.poll(async () => (await stored(page)).synths[0].pattern.automation?.cutoff?.filter((value: number | null) => value !== null).length).toBe(2);
  expect((await stored(page)).synths[0].pattern.automationRamps, 'nothing is stored for a ramp that is off').toBeUndefined();

  await ramp.click();
  await expect(ramp).toHaveAttribute('aria-checked', 'true');
  await expect.poll(async () => (await stored(page)).synths[0].pattern.automationRamps).toEqual(['cutoff']);
  await expect.poll(async () => (await stored(page)).scenes[0].laneAutomationRamps?.[1]).toEqual(['cutoff']);

  // One Undo puts the ramp off again and leaves the values; it survives a reload when it is on.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => (await stored(page)).synths[0].pattern.automationRamps).toBeUndefined();
  await expect.poll(async () => (await stored(page)).synths[0].pattern.automation?.cutoff?.[4]).toBe(20000);
  await ramp.click();
  await expect.poll(async () => (await stored(page)).synths[0].pattern.automationRamps).toEqual(['cutoff']);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeAttached();
  await expect(lane(page).getByRole('switch', { name: 'Synth 1 Cutoff automation ramp', exact: true })).toHaveAttribute('aria-checked', 'true');

  // Playing sends the voice the steps' values and the ones between them, each at its own time. A lane's
  // audio is made when it first sounds, so it is given a note a whole bar long first.
  await lane(page).getByRole('button', { name: 'Piano Roll', exact: true }).click();
  await lane(page).getByRole('button', { name: 'C3 step 1', exact: true }).click();
  await page.getByLabel('Step 1 note length', { exact: true }).first().selectOption('16');
  await page.evaluate(() => { window.__params = []; });
  await page.getByRole('button', { name: /Play All/ }).click();
  await expect.poll(async () => {
    const sent = await page.evaluate(() => window.__params.filter(entry => entry.lane === 1 && typeof entry.params.filterFreq === 'number' && entry.time !== undefined).map(entry => entry.params.filterFreq));
    return sent.filter(value => value > 25 && value < 19_000).length;
  }, { timeout: 15_000, message: 'values between the two steps\' own were sent' }).toBeGreaterThan(3);
  await page.getByRole('button', { name: /Stop All/ }).click();
  expect(errors).toEqual([]);
});

test('a drum\'s ramp and an effects knob\'s ramp are switches by their rows, and an effects ramp moves the engine\'s parameter through values between', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.locator('[data-unit="drums"]').getByRole('button', { name: 'Select Snare', exact: true }).click();
  await page.getByLabel('Snare automation parameter', { exact: true }).selectOption('tune');
  const drumRamp = page.getByRole('switch', { name: 'Snare Tune automation ramp', exact: true });
  await expect(drumRamp).toHaveAttribute('aria-checked', 'false');
  await drumRamp.click();
  await expect.poll(async () => (await stored(page)).drumState.snare.stepAutomationRamps).toEqual(['tune']);
  await drumRamp.click();
  await expect.poll(async () => (await stored(page)).drumState.snare.stepAutomationRamps).toBeUndefined();

  await effects(page).getByLabel('Effects automation parameter', { exact: true }).selectOption('delay.mix');
  const fxRamp = effects(page).getByRole('switch', { name: 'Delay mix automation ramp', exact: true });
  await expect(fxRamp).toHaveAttribute('aria-checked', 'false');
  const cell = (step: number) => effects(page).getByRole('slider', { name: `Delay mix automation, step ${step}`, exact: true });
  await cell(1).focus();
  await page.keyboard.press('Home');
  await cell(9).focus();
  await page.keyboard.press('End');
  await fxRamp.click();
  await expect(fxRamp).toHaveAttribute('aria-checked', 'true');
  await expect.poll(async () => (await stored(page)).scenes[0].fxAutomationRamps).toEqual(['delay.mix']);

  // The effects' buses are made when the first sound reaches them, so there is a kick to hear. The mix is moved through
  // values between the two the steps hold (0 and 1; near 0 a level is glided to a very small number, never to 0).
  await page.evaluate(() => { window.__targets = []; });
  await page.getByRole('button', { name: 'Kick step 1', exact: true }).click();
  await page.getByRole('button', { name: /Play All/ }).click();
  await expect.poll(async () => (await page.evaluate(() => window.__targets)).filter(target => target.value > 0.1 && target.value < 0.9).length, { timeout: 15_000 }).toBeGreaterThan(3);
  await page.getByRole('button', { name: /Stop All/ }).click();
  await fxRamp.click();
  await expect.poll(async () => (await stored(page)).scenes[0].fxAutomationRamps).toBeUndefined();
  expect(errors).toEqual([]);
});
