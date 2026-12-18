import { expect, test, type Locator, type Page } from '@playwright/test';

// The effects unit's header in a row (its container narrower than 900px: the rack's side column on a
// screen 1800px wide or more, or a narrow screen) kept no room for the unit's "?" and "▾", and the
// Drum Return knob lay under them (the owner, 2026-12-17).

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
    localStorage.setItem('discobot_walkthrough_v1', 'seen');
  });
});

const box = async (locator: Locator) => (await locator.boundingBox())!;
const apart = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

async function check(page: Page) {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeAttached();
  const unit = page.locator('[data-unit="effects"]');
  const help = unit.getByRole('button', { name: 'Help for the effects', exact: true });
  const fold = unit.getByRole('button', { name: 'Hide the effects', exact: true });
  await help.scrollIntoViewIfNeeded();
  const returns = [unit.locator('.effects-returns .knob').nth(0), unit.locator('.effects-returns .knob').nth(1), unit.getByRole('switch', { name: 'Effects loop enabled' })];
  for (const button of [help, fold]) {
    for (const control of returns) expect(apart(await box(button), await box(control)), `${await button.getAttribute('aria-label')} is clear of a return or the switch`).toBe(true);
  }
}

test('the effects header keeps its "?" and "▾" clear of the returns in the rack\'s side column', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await check(page);
});

test('the effects header keeps its "?" and "▾" clear of the returns at the width the rack has on its own', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await check(page);
});
