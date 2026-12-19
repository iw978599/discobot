import { expect, test, type Page, type TestInfo } from '@playwright/test';

// A lane's notes played by a guest (the optional "notes" feature of the guest protocol). The example
// guest plays them when its address carries ?notes=1, as a plain sine here: a tone with no second
// harmonic, which Discobot's own voice for the lane has plenty of once it is a sawtooth (a new lane is a
// sine too), so an export says whose voice it is.

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'the sound and the messages are the same at both widths');
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
    localStorage.setItem('discobot_walkthrough_v1', 'seen');
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeVisible();
});

const lane = (page: Page) => page.getByRole('region', { name: 'Synth 1 module', exact: true });
const strip = (page: Page) => page.locator('[aria-label="Mixer Synth 1"]');
const unit = (page: Page) => page.getByRole('region', { name: /^Guest instrument / });
const guestOf = (page: Page) => unit(page).frameLocator('iframe');
const says = (page: Page) => guestOf(page).getByRole('status');
const figure = async (page: Page, pattern: RegExp) => Number(pattern.exec(await says(page).innerText())?.[1]);

async function addGuest(page: Page, testInfo: TestInfo) {
  await page.getByRole('button', { name: 'Project ▾', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Add Guest Instrument', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a guest instrument', exact: true });
  await dialog.getByLabel('Address of the instrument\'s page', { exact: true }).fill(`http://127.0.0.1:${Number(new URL(String(testInfo.project.use.baseURL)).port) + 1000}/__guest?notes=1`);
  await dialog.getByRole('button', { name: 'Add Guest', exact: true }).click();
  await expect(unit(page)).toHaveAttribute('data-status', 'ready');
  await guestOf(page).getByLabel('Sound', { exact: true }).selectOption('sine');
}
async function tempo(page: Page, bpm: string) {
  await page.locator('.tempo-led').click();
  await page.locator('.tempo-led-input').fill(bpm);
  await page.locator('.tempo-led-input').press('Enter');
}
// One note, on the second beat: step 5.
async function putNote(page: Page) {
  await lane(page).getByRole('button', { name: /^Select step 5( |$)/ }).click();
  await page.keyboard.press('a');
  await expect(lane(page).getByRole('button', { name: /^Select step 5 [A-G]/ })).toBeVisible();
}
async function playWith(page: Page, who: string | RegExp) {
  await page.getByRole('button', { name: 'Play Synth 1 with', exact: true }).click();
  await page.getByRole('menuitem', { name: who }).click();
}

interface Sound { level: (from: number, to: number, channel?: number) => number; at: (hz: number, from: number, to: number) => number }
async function exportWav(page: Page, testInfo: TestInfo, name: string): Promise<Sound> {
  const { readFile } = await import('node:fs/promises');
  const download = page.waitForEvent('download', { timeout: 40_000 });
  await page.locator('.transport').getByRole('button', { name: 'Export', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Export', exact: true });
  await dialog.getByRole('radio', { name: 'This scene', exact: true }).check();
  await dialog.getByRole('radio', { name: 'Audio', exact: true }).check();
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  const path = testInfo.outputPath(name);
  await (await download).saveAs(path);
  const bytes = await readFile(path);
  // 16-bit stereo at 44.1 kHz.
  const sample = (frame: number, channel: number) => bytes.readInt16LE(44 + frame * 4 + channel * 2) / 32768;
  return {
    level(from, to, channel = 0) {
      let sum = 0, count = 0;
      for (let frame = Math.round(from * 44100); frame < Math.round(to * 44100); frame++) { sum += sample(frame, channel) ** 2; count++; }
      return Math.sqrt(sum / count);
    },
    // How much of one pitch there is, both channels together.
    at(hz, from, to) {
      let real = 0, imaginary = 0, count = 0;
      for (let frame = Math.round(from * 44100); frame < Math.round(to * 44100); frame++) {
        const value = sample(frame, 0) + sample(frame, 1), turn = 2 * Math.PI * hz * frame / 44100;
        real += value * Math.cos(turn); imaginary += value * Math.sin(turn); count++;
      }
      return Math.hypot(real, imaginary) / count;
    },
  };
}

test('a lane played by a guest is heard through it once, on the beat, at the lane\'s level and pan, and comes back when the guest goes', async ({ page }, testInfo) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await tempo(page, '120');
  await putNote(page);
  await lane(page).getByRole('tab', { name: 'Sound', exact: true }).click();
  await lane(page).getByRole('tab', { name: 'Osc', exact: true }).click();
  await lane(page).getByLabel('Oscillator waveform', { exact: true }).selectOption('sawtooth');
  // Play With is on the lane's Notes level.
  await lane(page).getByRole('tab', { name: 'Notes', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play Synth 1 with', exact: true }), 'nothing is offered without a guest that takes notes').toHaveCount(0);
  const own = await exportWav(page, testInfo, 'own.wav');

  await addGuest(page, testInfo);
  await playWith(page, 'Beat Bell');
  await expect(says(page)).toContainText('Holding: synth:1 play');
  await expect(strip(page)).toHaveAttribute('data-handed', 'true');
  await expect(strip(page).locator('.mixer-name')).toContainText('→ Beat Bell');
  await expect(lane(page)).toContainText('→ Beat Bell');

  const played = await exportWav(page, testInfo, 'played.wav');
  const note = await figure(page, /last: note (\d+)/);
  const hz = 440 * 2 ** ((note - 69) / 12);
  const harmonic = (sound: Sound, from = 0.52, to = 0.6) => sound.at(hz * 2, from, to) / sound.at(hz, from, to);
  expect(harmonic(own), 'Discobot\'s own voice has a second harmonic').toBeGreaterThan(0.1);
  expect(played.at(hz, 0.52, 0.6), 'the guest\'s tone is there').toBeGreaterThan(0.01);
  expect(harmonic(played), 'and nothing of Discobot\'s own voice').toBeLessThan(0.05);
  expect(played.level(0.3, 0.48), 'not early').toBeLessThan(played.level(0.52, 0.6) / 10);
  expect(Math.abs(played.level(0.52, 0.6, 0) / played.level(0.52, 0.6, 1) - 1), 'in the middle').toBeLessThan(0.1);

  // At another tempo it lands on that tempo's beat.
  await tempo(page, '200');
  const faster = await exportWav(page, testInfo, 'faster.wav');
  expect(faster.level(0.31, 0.36)).toBeGreaterThan(faster.level(0.15, 0.29) * 10);
  await tempo(page, '120');

  // The lane's own level and pan are what it is heard at.
  const level = strip(page).getByLabel(/^Mixer Synth 1 level value$/);
  await level.fill('50%');
  await level.press('Enter');
  const pan = lane(page).getByLabel('Pan value', { exact: true });
  await lane(page).getByRole('tab', { name: 'Sound', exact: true }).click();
  await lane(page).getByRole('tab', { name: 'Amp', exact: true }).click();
  await pan.fill('R50');
  await pan.press('Enter');
  const moved = await exportWav(page, testInfo, 'moved.wav');
  expect(moved.level(0.52, 0.6, 1), 'panned right').toBeGreaterThan(moved.level(0.52, 0.6, 0) * 1.5);
  expect(moved.at(hz, 0.52, 0.6) / played.at(hz, 0.52, 0.6), 'and about half as loud').toBeLessThan(0.75);

  // Muted, the lane sends no notes and is silent.
  await strip(page).getByRole('button', { name: 'Mixer Synth 1 mute', exact: true }).click();
  const muted = await exportWav(page, testInfo, 'muted.wav');
  expect(muted.level(0.52, 0.6)).toBeLessThan(0.001);
  await strip(page).getByRole('button', { name: 'Mixer Synth 1 mute', exact: true }).click();

  // With the guest gone the lane is Discobot's again.
  await unit(page).getByRole('button', { name: 'Remove', exact: true }).click();
  await unit(page).getByRole('button', { name: 'Remove It', exact: true }).click();
  await expect(unit(page)).toHaveCount(0);
  await expect(strip(page)).not.toHaveAttribute('data-handed', 'true');
  expect(harmonic(await exportWav(page, testInfo, 'back.wav'))).toBeGreaterThan(0.1);
  expect(errors).toEqual([]);
});

test('notes reach the guest on the beat as the tempo changes, Stop leaves nothing sounding, and a guest may only listen', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await tempo(page, '150');
  await putNote(page);
  await addGuest(page, testInfo);
  // Chosen from inside the guest this time.
  const choice = guestOf(page).getByLabel('Lane', { exact: true });
  await expect(choice.locator('option', { hasText: 'Synth 1 · ' })).toHaveCount(1);
  await choice.selectOption('synth:1');
  await expect(says(page)).toContainText('Holding: synth:1 play');

  await page.getByRole('button', { name: /Play All/ }).click();
  await expect.poll(() => figure(page, /Notes heard: (\d+)/)).toBeGreaterThan(1);
  await expect.poll(async () => Number(await unit(page).getAttribute('data-audio-blocks')), { message: 'its sound crosses into the lane' }).toBeGreaterThan(10);
  await tempo(page, '100');
  await expect(says(page)).toContainText('Playing at 100 BPM');
  const before = await figure(page, /Notes heard: (\d+)/);
  await expect.poll(() => figure(page, /Notes heard: (\d+)/), { timeout: 12_000 }).toBeGreaterThan(before + 1);
  expect(await figure(page, /Furthest from a beat: ([\d.]+) ms/), 'each note is where its beat is').toBeLessThan(5);

  // A key held when the music stops is let go too.
  await page.keyboard.down('d');
  await expect(says(page)).toContainText('last: on ');
  await page.getByRole('button', { name: /Stop All/ }).click();
  await expect(says(page)).toContainText('Sounding: 0');
  await page.keyboard.up('d');

  // Listening takes nothing: the lane is Discobot's own, and the guest still hears of its notes.
  await guestOf(page).getByLabel('Only listen', { exact: true }).check();
  await expect(says(page)).toContainText('Holding: synth:1 listen');
  await expect(strip(page)).not.toHaveAttribute('data-handed', 'true');
  const heard = await figure(page, /Notes heard: (\d+)/);
  await page.getByRole('button', { name: /Play All/ }).click();
  await expect.poll(() => figure(page, /Notes heard: (\d+)/)).toBeGreaterThan(heard);
  expect(await figure(page, /Sounding: (\d+)/)).toBe(0);
  await page.getByRole('button', { name: /Stop All/ }).click();

  // Played again, then taken back from Discobot's side.
  await playWith(page, 'Beat Bell');
  await expect(strip(page)).toHaveAttribute('data-handed', 'true');
  await playWith(page, 'Its Own Sound');
  await expect(strip(page)).not.toHaveAttribute('data-handed', 'true');
  await expect(says(page)).toContainText('Holding: nothing');
  expect(errors).toEqual([]);
});
