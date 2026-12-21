import { expect, test, type Locator, type Page } from '@playwright/test';

// The Glass look (docs/agents/style-book.md): switched from the header, this browser's choice, Classic by default.

const onPhone = (page: Page) => {
  const size = page.viewportSize();
  return size !== null && (size.width <= 1059 || (size.width <= 960 && size.height <= 500 && size.width > size.height));
};
async function look(page: Page, name: 'New Look' | 'Classic Look') {
  const phone = onPhone(page);
  if (phone && !await page.getByRole('dialog', { name: 'More controls', exact: true }).isVisible()) await page.getByRole('button', { name: 'More controls', exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
  if (phone) await page.getByRole('button', { name: 'Close more controls', exact: true }).click();
}
const chosen = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-look'));
const ready = (page: Page) => expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeVisible();
const left = async (target: Locator) => (await target.first().boundingBox())!.x;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
    localStorage.setItem('discobot_walkthrough_v1', 'seen');
  });
  await page.goto('./');
  await ready(page);
});

test('the header switches to the new look, which survives a reload, and back', async ({ page }) => {
  expect(await chosen(page), 'the classic look sets nothing').toBeNull();
  await look(page, 'New Look');
  await expect.poll(() => chosen(page)).toBe('glass');
  await page.reload();
  await ready(page);
  expect(await chosen(page), 'kept in this browser').toBe('glass');
  await look(page, 'Classic Look');
  await expect.poll(() => chosen(page)).toBeNull();
});

test('the classic top bar is still one line with the switch on it', async ({ page }) => {
  test.skip(onPhone(page), 'a phone has the rest of the bar in a sheet');
  await page.evaluate(() => document.fonts.ready);
  const [play, last] = [(await page.getByRole('button', { name: /Play All/ }).boundingBox())!, (await page.getByRole('button', { name: 'New Look', exact: true }).boundingBox())!];
  expect(last.y, 'the last button is beside Play, not under it').toBeLessThan(play.y + play.height);
});

test('an effect\'s name is its switch, and a knob still turns', async ({ page }) => {
  await look(page, 'New Look');
  const drive = page.getByRole('switch', { name: 'Drive enabled', exact: true });
  await expect(drive).toHaveText('Drive');
  const was = await drive.getAttribute('aria-checked');
  await drive.click();
  await expect(drive).toHaveAttribute('aria-checked', was === 'true' ? 'false' : 'true');
  const knob = page.getByRole('slider', { name: 'Synth 1 level', exact: true });
  const arc = () => knob.locator('.dial-lit').getAttribute('stroke-dasharray');
  const before = await arc();
  await knob.focus();
  await knob.press('ArrowDown');
  await expect.poll(arc).not.toBe(before);
});

test('steps, piano roll and drum grid share their columns', async ({ page }) => {
  test.skip(onPhone(page), 'a phone has them eight to a row');
  await look(page, 'New Look');
  await page.getByRole('button', { name: 'Piano Roll', exact: true }).click();
  const lane = page.getByRole('region', { name: 'Synth 1 module', exact: true });
  await expect(lane.locator('.piano-roll-cell').first()).toBeVisible();
  for (const step of [0, 7, 15]) {
    const at = await left(lane.locator('.step-cell').nth(step));
    expect(Math.abs(await left(lane.locator('.piano-roll-step-header').nth(step)) - at), `roll, step ${step + 1}`).toBeLessThanOrEqual(1.5);
    expect(Math.abs(await left(page.getByRole('button', { name: `Kick step ${step + 1}`, exact: true })) - at), `drums, step ${step + 1}`).toBeLessThanOrEqual(1.5);
  }
});

test('nothing runs off the side in the new look, in the rack or the desk', async ({ page }) => {
  await look(page, 'New Look');
  const over = () => page.locator('.rack-page').first().evaluate(element => element.scrollWidth - element.clientWidth);
  await expect.poll(over).toBeLessThanOrEqual(0);
  await page.evaluate(() => localStorage.setItem('discobot_layout_v1', 'desk'));
  await page.reload();
  await ready(page);
  await expect.poll(over).toBeLessThanOrEqual(0);
});

test('the top bar is one line, its words and the Scene and Song switch are whole, and the open drum can be read', async ({ page }) => {
  await look(page, 'New Look');
  await page.evaluate(() => document.fonts.ready);
  if (!onPhone(page)) {
    const [play, last] = [(await page.getByRole('button', { name: /Play All/ }).boundingBox())!, (await page.getByRole('button', { name: 'Classic Look', exact: true }).boundingBox())!];
    expect(last.y, 'the last button is beside Play, not under it').toBeLessThan(play.y + play.height);
    const main = page.getByRole('group', { name: 'Mixer Main', exact: true }), synths = page.getByRole('group', { name: 'Mixer Synths', exact: true });
    expect(Math.abs((await main.boundingBox())!.y - (await synths.boundingBox())!.y), 'the mixer is one row').toBeLessThanOrEqual(1);
  }
  const cut = await page.getByRole('group', { name: 'Play mode', exact: true }).getByRole('button').evaluateAll(found => found.filter(button => button.scrollWidth > button.clientWidth).length);
  expect(cut, 'Scene and Song').toBe(0);
  const readable = async (target: Locator, what: string) => {
  const [ink, tag] = await target.evaluate((element) => { const page = getComputedStyle(element.closest('.rack-page')!), probe = document.createElement('i'); probe.style.color = page.getPropertyValue('--text-on'); element.append(probe); const on = getComputedStyle(probe).color; probe.remove(); return [getComputedStyle(element).color, on]; });
  expect(ink, `a dark word on ${what}`).toBe(tag);
  };
  await readable(page.locator('.drum-grid-row.selected .drum-name'), 'the drum\'s colour');
  await readable(page.getByRole('group', { name: 'Play mode', exact: true }).getByRole('button', { name: 'Scene', exact: true }), 'the lit Scene button');
  const mute = page.getByRole('button', { name: 'Mute Synth 1', exact: true });
  await mute.click();
  await expect(mute).toHaveAttribute('aria-pressed', 'true');
  await readable(mute, 'a lit mute');
});
