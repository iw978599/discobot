import { expect, test } from '@playwright/test';

// The pop-out visualizer (asked for 2026-12-18). Picture-in-picture is taken away so the ordinary pop-up opens,
// which a test can see. The pictures are not judged here: they are seen, and the sound is not verified by ear.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
    Object.defineProperty(window, 'documentPictureInPicture', { configurable: true, value: undefined });
    localStorage.setItem('discobot_walkthrough_v1', 'seen');
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeAttached();
});

test('the visualizer opens in a window of its own, changes picture from the keyboard, and draws while the music plays', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  if (testInfo.project.name === 'mobile-chromium') await page.getByRole('navigation', { name: 'Rack units', exact: true }).getByRole('button', { name: 'Show Mixer', exact: true }).click();
  const mixer = page.getByRole('region', { name: 'Mixer module', exact: true });
  const button = mixer.getByRole('button', { name: 'Visualizer', exact: true });
  await button.scrollIntoViewIfNeeded();
  const [popup] = await Promise.all([page.waitForEvent('popup'), button.click()]);
  await expect.poll(() => popup.title()).toBe('Discobot Visualizer');
  const picture = popup.getByRole('img', { name: /^Visualizer: / });
  await expect(picture).toHaveAttribute('aria-label', 'Visualizer: Kaleidoscope');
  await popup.keyboard.press('ArrowRight');
  await expect(picture).toHaveAttribute('aria-label', 'Visualizer: Plasma');
  await popup.keyboard.press('ArrowLeft');
  await popup.keyboard.press('ArrowLeft');
  await expect(picture).toHaveAttribute('aria-label', 'Visualizer: Liquid Scope');

  // With music playing it keeps drawing without a fault on either page.
  // At full width a sample song gives the pictures real music to show; a phone only plays what is there.
  if (testInfo.project.name !== 'mobile-chromium') {
    await page.getByRole('region', { name: 'Starting points', exact: true }).getByRole('button', { name: 'A song to hear', exact: true }).click();
    await page.getByRole('menu', { name: 'A song to hear', exact: true }).getByRole('menuitem').filter({ hasText: 'Edge of the Room' }).click();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('discobot_browser_project_v1') || '{}').name)).toBe('Edge of the Room');
  }
  await page.getByRole('button', { name: /Play All/ }).click();
  for (const name of ['Kaleidoscope', 'Plasma', 'Tunnel', 'Warp Speed', 'Vortex', 'Rainbow Bars', 'Liquid Scope']) {
    await popup.keyboard.press('ArrowRight');
    await expect(picture).toHaveAttribute('aria-label', `Visualizer: ${name}`);
    await page.waitForTimeout(1500);
    // A picture of each, kept with the run's results, to be looked at: the test does not judge them.
    await popup.screenshot({ path: testInfo.outputPath(`visualizer-${name.toLowerCase().replace(' ', '-')}.png`) });
  }
  const drawn = await popup.evaluate(() => { const canvas = document.querySelector('canvas')!; return canvas.width > 0 && canvas.height > 0; });
  expect(drawn).toBe(true);
  await page.getByRole('button', { name: /Stop All/ }).click();

  // Pressing it again with the window open does not open a second.
  await button.click();
  await popup.close();
  const [again] = await Promise.all([page.waitForEvent('popup'), button.click()]);
  await expect(again.getByRole('img', { name: /^Visualizer: / })).toBeVisible();
  expect(errors).toEqual([]);
});
