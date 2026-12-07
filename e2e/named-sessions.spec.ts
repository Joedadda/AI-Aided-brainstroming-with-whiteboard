import { expect, test, type Page } from '@playwright/test';
import type { Exploration, PrivateSession } from '../shared/types.ts';

// PRD - Named Sessions and New Session, section 6. Offline mock AI, real pointer events and keys.

async function join(page: Page, url: string, name: string) {
  await page.goto(url);
  const created = page.waitForResponse((response) => response.url().endsWith('/api/profile') && response.request().method() === 'POST');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill(name);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  return (await (await created).json()).token as string;
}

async function sample(page: Page) {
  const token = await join(page, '/', 'Name tester');
  await page.getByRole('button', { name: 'More demo boards' }).click();
  await page.getByRole('button', { name: 'Start a sample case' }).click();
  await expect(page).toHaveURL(/\/b\/[\w-]+$/);
  const boardUrl = page.url();
  return { boardUrl, boardId: boardUrl.split('/').at(-1)!, headers: { Authorization: 'Bearer ' + token } };
}

const heading = (page: Page) => page.getByTestId('session-name');
const composer = (page: Page) => page.getByRole('textbox', { name: 'Message the Agent' });
const newSession = (page: Page) => page.getByTestId('new-session');

async function openAgent(page: Page) {
  await page.getByRole('button', { name: 'Fit to content' }).waitFor();
  if (!(await composer(page).isVisible())) await page.getByRole('button', { name: 'Agent', exact: true }).click();
  await expect(composer(page)).toBeVisible();
}

async function send(page: Page, text = 'What are the strongest objections?') {
  await composer(page).fill(text);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('log').getByText(/The strongest objections:/).last()).toBeVisible();
}

test('a session is named after its first reply, renamed in place, and the name is private', async ({ page, browser }) => {
  const { boardId, boardUrl, headers } = await sample(page);
  const sessions = async () => ((await (await page.request.get(`/api/boards/${boardId}/sessions`, { headers })).json()).sessions as PrivateSession[]);

  await openAgent(page);
  await expect(heading(page)).toHaveText('Agent');
  await send(page);
  // The mock names a session "About" and the first three words of the first message.
  await expect(heading(page)).toHaveText('About What are the');
  await expect.poll(async () => (await sessions())[0]?.title).toBe('About What are the');
  await page.screenshot({ path: 'test-results/named-sessions/named-heading.png' });

  // Hover, click, the field opens with the name selected; Enter saves.
  await heading(page).hover();
  await heading(page).click();
  const field = page.getByRole('textbox', { name: 'Session name' });
  await expect(field).toBeFocused();
  expect(await field.evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart!, el.selectionEnd!))).toBe('About What are the');
  await page.screenshot({ path: 'test-results/named-sessions/editing.png' });
  await page.keyboard.type('Invite step objections');
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('Invite step objections');
  await expect(heading(page)).toBeFocused();
  await expect.poll(async () => (await sessions())[0]?.title).toBe('Invite step objections');

  // Escape cancels.
  await page.keyboard.press('Enter');
  await page.keyboard.type('Something else');
  await page.keyboard.press('Escape');
  await expect(heading(page)).toHaveText('Invite step objections');

  // Leaving the field saves.
  await heading(page).click();
  await page.keyboard.type('Invite step risks');
  await composer(page).click();
  await expect(heading(page)).toHaveText('Invite step risks');

  // The expanded chat shows the same name, and it survives a reload.
  const ex = (await sessions())[0];
  await page.reload();
  await openAgent(page);
  await expect(heading(page)).toHaveText('Invite step risks');
  await page.getByRole('button', { name: 'Open private session' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Invite step risks');

  // A person's name is never replaced by an automatic one.
  const again = await page.request.post(`/api/explorations/${ex.id}/auto-name`, { headers });
  expect((await again.json()).name).toBe('Invite step risks');

  // Line breaks and markdown are cleaned; too long is refused.
  const tidy = await page.request.patch(`/api/explorations/${ex.id}`, { headers, data: { name: '**Two**\nlines' } });
  expect((await tidy.json()).name).toBe('Two lines');
  const long = await page.request.patch(`/api/explorations/${ex.id}`, { headers, data: { name: 'x'.repeat(61) } });
  expect(long.status()).toBe(400);

  // Clearing returns to an automatic name.
  await page.goto(boardUrl);
  await openAgent(page);
  await heading(page).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('About What are the');

  // Another person cannot read or change the name, and it is not in anything they can read.
  const other = await browser.newPage();
  const otherToken = await join(other, boardUrl, 'Someone else');
  const otherHeaders = { Authorization: 'Bearer ' + otherToken };
  expect((await other.request.get(`/api/explorations/${ex.id}`, { headers: otherHeaders })).status()).toBe(404);
  expect((await other.request.patch(`/api/explorations/${ex.id}`, { headers: otherHeaders, data: { name: 'Taken' } })).status()).toBe(404);
  expect((await other.request.post(`/api/explorations/${ex.id}/auto-name`, { headers: otherHeaders })).status()).toBe(404);
  const theirs = await (await other.request.get(`/api/boards/${boardId}/sessions`, { headers: otherHeaders })).json();
  expect(JSON.stringify(theirs)).not.toContain('About What are the');
  await other.close();
});

test('New session starts an empty context window and keeps the old one', async ({ page }) => {
  const { boardId, headers } = await sample(page);
  const sessions = async () => ((await (await page.request.get(`/api/boards/${boardId}/sessions`, { headers })).json()).sessions as PrivateSession[]);
  await openAgent(page);
  await page.screenshot({ path: 'test-results/named-sessions/empty-heading.png' });
  await send(page);
  const [first] = await sessions();

  // Disabled while a reply streams, enabled after.
  await composer(page).fill('What are we not seeing?');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(newSession(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByRole('log').getByText(/A few things the notes do not cover/)).toBeVisible();
  await expect(newSession(page)).toHaveAttribute('aria-disabled', 'false');

  // Unsent text stays with the old session.
  await composer(page).fill('Half a thought');
  await newSession(page).click();
  await expect(heading(page)).toHaveText('Agent');
  await expect(page.getByRole('log').getByRole('article')).toHaveCount(0);
  await expect(composer(page)).toHaveValue('');
  await expect(composer(page)).toBeFocused();
  await expect.poll(async () => (await sessions()).length).toBe(2);
  const all = await sessions();
  const fresh = all.find((s) => s.id !== first.id)!;
  // The list shows both without a reload.
  await page.getByRole('button', { name: /^Problem/ }).first().click();
  await expect(page.getByText('About What are the')).toBeVisible();

  // The new session has none of the old cards, context or messages.
  const freshEx = (await (await page.request.get(`/api/explorations/${fresh.id}`, { headers })).json()) as Exploration;
  expect(freshEx.messages).toHaveLength(0);
  expect(freshEx.snapshot.notes).toHaveLength(0);
  expect(freshEx.snapshot.chips.filter((c) => c.private)).toHaveLength(0);
  const oldEx = (await (await page.request.get(`/api/explorations/${first.id}`, { headers })).json()) as Exploration;
  expect(oldEx.messages.length).toBeGreaterThanOrEqual(4);

  // An empty session is not stacked: New session again just focuses the box.
  await openAgent(page);
  await page.getByRole('button', { name: 'Fit to content' }).focus();
  await newSession(page).click();
  await expect(composer(page)).toBeFocused();
  expect((await sessions()).length).toBe(2);

  // Server: mode new with no cards always inserts a row, even with an open session.
  const made = await page.request.post('/api/explorations', { headers, data: { boardId, noteIds: [], mode: 'new' } });
  expect((await made.json()).explorationId).not.toBe(fresh.id);
  expect((await sessions()).length).toBe(3);

  // Back to the first session: its unsent text is still there.
  await page.getByRole('button', { name: /^Problem/ }).first().click();
  await page.getByText('About What are the').click();
  await expect(composer(page)).toHaveValue('Half a thought');
});

test('the Agent heading switches between current and previous sessions', async ({ page }, testInfo) => {
  const { boardId, boardUrl, headers } = await sample(page);
  await openAgent(page);
  const switcher = page.getByRole('button', { name: 'Switch session' });
  const menu = page.getByRole('menu', { name: 'Your sessions' });
  await switcher.click();
  await expect(menu.getByText('No sessions yet.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(switcher).toBeFocused();

  const first = 'What are the strongest objections to the invite step?';
  const second = 'What objections should we test in onboarding?';
  await send(page, first);
  await expect(heading(page)).toHaveText('About What are the');
  const saved = await page.request.get(`/api/boards/${boardId}/sessions`, { headers });
  const firstId = (await saved.json()).sessions[0].id;
  await composer(page).fill('A draft about invites');
  await newSession(page).click();
  await expect(heading(page)).toHaveText('Agent');
  await send(page, second);
  await expect(heading(page)).toHaveText('About What objections should');

  await switcher.click();
  const current = menu.getByRole('menuitemradio', { name: /About What objections should/ });
  const previous = menu.getByRole('menuitemradio', { name: /About What are the/ });
  await expect(current).toBeChecked();
  await expect(previous).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('agent-session-menu.png'), animations: 'disabled' });
  await previous.click();
  await expect(menu).toBeHidden();
  await expect(page).toHaveURL(boardUrl);
  await expect(heading(page)).toHaveText('About What are the');
  await expect(composer(page)).toHaveValue('A draft about invites');
  await expect(page.getByRole('log').getByText(first, { exact: true })).toBeVisible();
  await expect(page.getByRole('log').getByText(second, { exact: true })).toHaveCount(0);

  await switcher.focus();
  await page.keyboard.press('Enter');
  await expect(menu.getByRole('menuitemradio').first()).toBeChecked();
  await page.keyboard.press('End');
  await expect(current).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('log').getByText(second, { exact: true })).toBeVisible();

  // History also lists closed sessions, which open in the read-only conversation view.
  expect((await page.request.post(`/api/explorations/${firstId}/close`, { headers })).ok()).toBeTruthy();
  await switcher.click();
  await menu.getByRole('menuitem', { name: /About What are the.*Closed/ }).click();
  await expect(page).toHaveURL(`${boardUrl}/canvas/${firstId}`);
  await expect(page.getByRole('heading', { name: 'About What are the' })).toBeVisible();
  await expect(page.getByText(first, { exact: true })).toBeVisible();
  await expect(composer(page)).toHaveCount(0);
});
