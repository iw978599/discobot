import { expect, test, type Page } from '@playwright/test';

// At phone width the top bar is one line, and the rest of it is in the sheet its last button
// raises. `more` raises the sheet before something in it is used, and does nothing on a wide
// screen; `less` puts it away again after something that leaves it up.
const onPhone = (page: Page) => {
  const size = page.viewportSize();
  return size !== null && (size.width <= 1059 || (size.width <= 960 && size.height <= 500 && size.width > size.height));
};
const more = async (page: Page) => {
  if (!onPhone(page) || await page.getByRole('dialog', { name: 'More controls', exact: true }).isVisible()) return;
  await page.getByRole('button', { name: 'More controls', exact: true }).click();
};
const less = async (page: Page) => {
  if (await page.getByRole('dialog', { name: 'More controls', exact: true }).isVisible()) await page.getByRole('button', { name: 'Close more controls', exact: true }).click();
};

const SESSION_KEY = 'discobot_session_v1';
const PASSWORD = 'correct horse battery';
const apiUrl = (baseURL: string) => `http://127.0.0.1:${Number(new URL(baseURL).port) + 1000}`;

async function openAccount(page: Page) {
  await more(page);
  await page.getByRole('button', { name: /^(Sign in|Account: .+)$/ }).click();
  return page.getByRole('dialog', { name: 'Account', exact: true });
}

async function keepRecoveryCode(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Account', exact: true });
  const shown = dialog.getByLabel('Your new recovery code', { exact: true });
  await expect(shown).toHaveText(/^(\w{5}-){4}\w{5}$/);
  const code = (await shown.textContent()) || '';
  await expect(dialog.getByRole('button', { name: 'Done', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog, 'the code cannot be dismissed by accident').toBeVisible();
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  return code;
}

test.beforeEach(async ({ page, request }, testInfo) => {
  await request.post(`${apiUrl(String(testInfo.project.use.baseURL))}/__reset`);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: undefined });
    localStorage.setItem('discobot_walkthrough_v1', 'seen');
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Discobot', exact: true })).toBeVisible();
});

test('the owner creates an account, invites a friend, and both can get back in', async ({ page, browser }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL);
  const apiRequests: string[] = [];
  page.on('request', request => { if (request.url().startsWith(apiUrl(baseURL))) apiRequests.push(new URL(request.url()).pathname); });

  let dialog = await openAccount(page);
  await expect(dialog).toContainText('No email address, no name');
  expect(apiRequests, 'looking at the sign-in form contacts nobody').toEqual([]);

  await dialog.getByRole('tab', { name: 'Create Account', exact: true }).click();
  await dialog.getByLabel('Username', { exact: true }).fill('Ian');
  await dialog.getByLabel('Password', { exact: true }).fill('password123');
  await dialog.getByLabel('Invite code', { exact: true }).fill('browser-test-owner');
  await dialog.getByRole('button', { name: 'Create Account', exact: true }).last().click();
  await expect(dialog.getByRole('alert')).toContainText('too easy to guess');
  await dialog.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await dialog.getByLabel('Password', { exact: true }).press('Enter');
  const ownerCode = await keepRecoveryCode(page);

  await expect(dialog).toContainText('Signed in as Ian');
  // On a phone this button is in the top bar's sheet, which cannot be raised from under a dialog.
  if (!onPhone(page)) await expect(page.getByRole('button', { name: 'Account: Ian', exact: true })).toBeVisible();
  const stored = await page.evaluate(key => localStorage.getItem(key) || '', SESSION_KEY);
  expect(stored, 'the browser keeps a session token, never the password or the recovery code').not.toContain(PASSWORD);
  expect(stored).not.toContain(ownerCode);

  await dialog.getByRole('button', { name: 'New Invite Code', exact: true }).click();
  const inviteRow = dialog.getByRole('group', { name: /^Invite / });
  await expect(inviteRow).toContainText('Not used yet');
  const invite = (await inviteRow.locator('strong').textContent()) || '';
  expect(invite).toMatch(/^(\w{5}-){2}\w{5}$/);

  // A friend, in a browser of their own.
  const friendContext = await browser.newContext({ baseURL });
  const friend = await friendContext.newPage();
  await friend.addInitScript(() => { localStorage.setItem('discobot_walkthrough_v1', 'seen'); });
  await friend.goto('./');
  const friendDialog = await openAccount(friend);
  await friendDialog.getByRole('tab', { name: 'Create Account', exact: true }).click();
  await friendDialog.getByLabel('Username', { exact: true }).fill('ian');
  await friendDialog.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await friendDialog.getByLabel('Invite code', { exact: true }).fill(invite);
  await friendDialog.getByLabel('Invite code', { exact: true }).press('Enter');
  await expect(friendDialog.getByRole('alert')).toContainText('taken');
  await friendDialog.getByLabel('Username', { exact: true }).fill('Disco_Dana');
  await friendDialog.getByLabel('Invite code', { exact: true }).press('Enter');
  const friendCode = await keepRecoveryCode(friend);
  await expect(friendDialog).toContainText('Signed in as Disco_Dana');
  await expect(friendDialog.getByRole('button', { name: 'New Invite Code', exact: true }), 'members cannot make invites').toHaveCount(0);

  // The friend forgets the password and uses the recovery code.
  await friendDialog.getByRole('button', { name: 'Sign Out', exact: true }).click();
  await friendDialog.getByLabel('Username', { exact: true }).fill('disco_dana');
  await friendDialog.getByLabel('Password', { exact: true }).fill('not the right password');
  await friendDialog.getByLabel('Password', { exact: true }).press('Enter');
  await expect(friendDialog.getByRole('alert')).toContainText('username or password is not right');
  await friendDialog.getByRole('tab', { name: 'Forgot Password', exact: true }).click();
  await friendDialog.getByLabel('Recovery code', { exact: true }).fill(friendCode.toLowerCase());
  await friendDialog.getByLabel('New password', { exact: true }).fill('a brand new passphrase');
  await friendDialog.getByLabel('New password', { exact: true }).press('Enter');
  expect(await keepRecoveryCode(friend), 'recovering hands out a fresh code').not.toBe(friendCode);
  await expect(friendDialog).toContainText('Signed in as Disco_Dana');
  await friend.reload();
  await more(friend);
  await expect(friend.getByRole('button', { name: 'Account: Disco_Dana', exact: true }), 'a reload stays signed in').toBeVisible();
  await less(friend);

  // The owner sees the invite was used, then removes the friend.
  await page.keyboard.press('Escape');
  dialog = await openAccount(page);
  await expect(dialog.getByRole('group', { name: /^Invite / })).toContainText('by Disco_Dana');
  await dialog.getByRole('group', { name: 'Member Disco_Dana', exact: true }).getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('dialog', { name: 'Remove this account?', exact: true }).getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(dialog.getByRole('group', { name: 'Member Disco_Dana', exact: true })).toHaveCount(0);
  await openAccount(friend);
  // On a phone this button is in the top bar's sheet, which cannot be raised from under a dialog.
  if (onPhone(friend)) await expect(friend.getByRole('dialog', { name: 'Account', exact: true }).getByRole('tab', { name: 'Sign In', exact: true }), 'a removed account is signed out the next time it is checked').toBeVisible();
  else await expect(friend.getByRole('button', { name: 'Sign in', exact: true }), 'a removed account is signed out the next time it is checked').toBeVisible();
  await friendContext.close();

  // Change password, then delete the account.
  await dialog.getByRole('button', { name: 'Change Password', exact: true }).click();
  await dialog.getByLabel('Current password', { exact: true }).fill(PASSWORD);
  await dialog.getByLabel('New password', { exact: true }).fill('a much longer password');
  await dialog.getByLabel('New password', { exact: true }).press('Enter');
  await expect(dialog.getByRole('status')).toContainText('Password changed');
  await dialog.getByRole('button', { name: 'Delete Account', exact: true }).click();
  await dialog.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Delete My Account', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('password is not right');
  await dialog.getByLabel('Password', { exact: true }).fill('a much longer password');
  await dialog.getByRole('button', { name: 'Delete My Account', exact: true }).click();
  await expect(dialog.getByRole('tab', { name: 'Sign In', exact: true })).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), SESSION_KEY)).toBeNull();
  // On a phone this button is in the top bar's sheet, which cannot be raised from under a dialog.
  if (!onPhone(page)) await expect(page.getByRole('button', { name: /^Project: / }), 'the projects in this browser are untouched').toBeVisible();
});

test('signing in, changing account and signing out in another page of the site is noticed here', async ({ page, request }, testInfo) => {
  const api = apiUrl(String(testInfo.project.use.baseURL));
  const post = async (path: string, data: unknown, token?: string) => (await request.post(`${api}${path}`, { data, headers: token ? { Authorization: `Bearer ${token}` } : {} })).json();
  const ian = await post('/signup', { username: 'Ian', password: PASSWORD, invite: 'browser-test-owner' });
  const { code } = await post('/invites', {}, ian.token);
  const dana = await post('/signup', { username: 'Dana', password: PASSWORD, invite: code });

  // Stands in for Discobot Rack: a page of the same site that is not the studio and shares its storage.
  const other = await page.context().newPage();
  await other.goto('./audio-worklet.js');
  const become = (session: { token: string; user: unknown } | null) => other.evaluate(([key, value]) => {
    if (value) localStorage.setItem(key, value); else localStorage.removeItem(key);
  }, [SESSION_KEY, session ? JSON.stringify({ token: session.token, user: session.user }) : ''] as const);

  await become(ian);
  await more(page);
  await expect(page.getByRole('button', { name: 'Account: Ian', exact: true })).toBeVisible();

  // A question asked as Ian is still on its way when Dana signs in there, and is then refused.
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/me', async route => { await held; await route.continue(); });
  const asked = page.waitForRequest(sent => sent.url() === `${api}/me` && sent.method() === 'GET');
  const dialog = await openAccount(page);
  await asked;
  await become(dana);
  await expect(dialog).toContainText('Signed in as Dana');
  await post('/signout', {}, ian.token);
  const answered = page.waitForResponse(response => response.url() === `${api}/me` && response.status() === 401);
  release();
  await answered;
  await page.waitForTimeout(300);
  await expect(dialog, 'the refusal was of Ian, not of Dana').toContainText('Signed in as Dana');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null')?.token, SESSION_KEY)).toBe(dana.token);

  await become(null);
  await expect(dialog.getByRole('tab', { name: 'Create Account', exact: true })).toBeVisible();
  await expect(dialog).not.toContainText('Signed in as');
});

test('a signed-out visit never contacts the account server, and the app works when it is down', async ({ page }, testInfo) => {
  const api = apiUrl(String(testInfo.project.use.baseURL));
  const apiRequests: string[] = [];
  page.on('request', request => { if (request.url().startsWith(api)) apiRequests.push(request.url()); });
  await page.reload();
  await page.getByRole('button', { name: 'Kick step 1', exact: true }).click();
  await page.getByRole('button', { name: /Play All/ }).click();
  await page.getByRole('button', { name: /Stop All/ }).click();
  expect(apiRequests).toEqual([]);

  await page.route(`${api}/**`, route => route.abort());
  const dialog = await openAccount(page);
  await dialog.getByLabel('Username', { exact: true }).fill('ian');
  await dialog.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await dialog.getByLabel('Password', { exact: true }).press('Enter');
  await expect(dialog.getByRole('alert')).toContainText('could not be reached');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Kick step 1', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
