import { expect, test, type Page } from '@playwright/test';
import type { Exploration, PrivateSession } from '../shared/types.ts';
import { clickExposedBoard } from './board-helpers.ts';

const first = [
  'Option A. Cut onboarding from six steps to three.',
  'Option B. Add reminders and streaks to bring people back.',
];
const more = [
  'Option C. Fix the "invite your flatmates" step.',
  'The biggest drop happens in the first session, during the six-step setup.',
  'A three-step onboarding could be designed and built in about a week.',
];

async function join(page: Page, url: string, name: string) {
  await page.goto(url);
  const created = page.waitForResponse((response) => response.url().endsWith('/api/profile') && response.request().method() === 'POST');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill(name);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  return (await (await created).json()).token as string;
}

async function sample(page: Page) {
  const token = await join(page, '/', 'Session author');
  await page.getByRole('button', { name: 'More demo boards' }).click();
  await page.getByRole('button', { name: 'Start a sample case' }).click();
  await expect(page).toHaveURL(/\/b\/[\w-]+$/);
  const boardUrl = page.url();
  return { boardUrl, boardId: boardUrl.split('/').at(-1)!, headers: { Authorization: 'Bearer ' + token } };
}

async function select(page: Page, texts: string[]) {
  await page.getByRole('button', { name: 'Fit to content' }).click();
  for (const [index, text] of texts.entries()) {
    await page.locator('.react-flow__node-sticky').getByText(text, { exact: true })
      .click({ modifiers: index ? ['Shift'] : [] });
    const editor = page.getByRole('textbox', { name: 'Sticky note text' });
    if (await editor.isVisible()) await editor.press('Escape');
  }
  await expect(page.locator('.react-flow__node-sticky.selected')).toHaveCount(texts.length);
  return page.locator('.react-flow__node-sticky.selected').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-id')!));
}

const launch = (page: Page) => page.getByRole('button', { name: 'Explore privately', exact: true });
const close = (page: Page) => page.getByRole('button', { name: 'Close session', exact: true }).click();
const choice = (page: Page) => page.getByRole('dialog', { name: 'Continue your open session?' });
const strip = (page: Page) => page.getByTestId('selected-cards-bar');
function agent(page: Page) {
  return page.getByRole('button', { name: 'Agent', exact: true });
}

async function send(page: Page, message = 'What are the strongest objections?') {
  await page.getByRole('textbox', { name: 'Message the Agent' }).fill(message);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('log').getByText(/The strongest objections:/)).toBeVisible();
}

test('taking cards asks before changing a session and supports both choices', async ({ page }, testInfo) => {
  const { boardId, headers } = await sample(page);
  const creations: unknown[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/explorations')) creations.push(request.postDataJSON());
  });
  const sessions = async () => {
    const response = await page.request.get('/api/boards/' + boardId + '/sessions', { headers });
    return (await response.json()).sessions as PrivateSession[];
  };

  const ids = await select(page, first);
  await launch(page).click();
  await expect(strip(page)).toHaveText("You've selected 2 cards");
  await expect(choice(page)).toHaveCount(0);
  const originalUrl = page.url();
  const originalId = originalUrl.split('/').at(-1)!;
  await send(page);

  await close(page);
  await select(page, first);
  await launch(page).click();
  await expect(page).toHaveURL(originalUrl);
  expect(creations).toHaveLength(1);

  await close(page);
  await select(page, [first[0], ...more.slice(0, 2)]);
  await launch(page).click();
  await expect(choice(page)).toContainText('You selected 2 new cards');
  await page.keyboard.press('Escape');
  await expect(choice(page)).toBeHidden();
  await expect(launch(page)).toBeFocused();
  expect(creations).toHaveLength(1);
  await launch(page).press('Enter');
  await choice(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(choice(page)).toBeHidden();
  await expect(launch(page)).toBeFocused();
  expect(creations).toHaveLength(1);
  await launch(page).click();
  await expect(choice(page)).toBeVisible();
  await clickExposedBoard(page, 8, 8);
  await expect(choice(page)).toBeHidden();
  expect(creations).toHaveLength(1);

  await select(page, more);
  await launch(page).click();
  await expect(choice(page)).toContainText('has 2 cards. You selected 3 new cards.');
  expect(creations).toHaveLength(1);
  await page.screenshot({ path: testInfo.outputPath('private-session-choice.png'), animations: 'disabled' });
  await choice(page).getByRole('button', { name: 'Start a new session' }).click();
  await expect(strip(page)).toHaveText("You've selected 3 cards");
  const newerUrl = page.url();
  expect(newerUrl).not.toBe(originalUrl);
  await expect(page.getByRole('log')).toBeEmpty();
  const closedImage = testInfo.outputPath('selected-cards-closed.png');
  const openImage = testInfo.outputPath('selected-cards-open.png');
  await page.screenshot({ path: closedImage, animations: 'disabled' });
  const disclosure = strip(page).getByRole('button', { name: /You've selected/ });
  const summaries: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/cards-summary')) summaries.push(request.url());
  });
  await disclosure.focus();
  await disclosure.press('Space');
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
  // Open: a short AI summary instead of the card list (user request, 7 Dec). Offline it is the cards' opening words.
  const summary = page.getByTestId('selected-cards-summary');
  await expect(summary).toContainText('Option C. Fix the "invite your flatmates" step');
  await expect(summary).toContainText('and 1 more.');
  await expect(strip(page).getByRole('listitem')).toHaveCount(0);
  await expect(page).toHaveURL(newerUrl);
  await page.screenshot({ path: openImage, animations: 'disabled' });

  // "View cards", a plain text button at the bottom right, opens every selected card as a card.
  const viewCards = strip(page).getByRole('button', { name: 'View cards', exact: true });
  // Right edge of the strip's content column (the full-width disclosure row) and below the summary.
  const rowBox = (await disclosure.boundingBox())!;
  const viewBox = (await viewCards.boundingBox())!;
  expect(Math.abs(rowBox.x + rowBox.width - (viewBox.x + viewBox.width))).toBeLessThan(2);
  expect(viewBox.y).toBeGreaterThan((await summary.boundingBox())!.y);
  expect(await viewCards.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  await viewCards.click();
  const overlay = page.getByRole('dialog', { name: /Selected cards/ });
  await expect(overlay).toBeVisible();
  await expect(overlay.locator('.sticky-note')).toHaveCount(3);
  for (const text of more) await expect(overlay.getByText(text, { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('selected-cards-overlay.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(overlay).toBeHidden();
  await expect(viewCards).toBeFocused();
  await viewCards.click();
  await overlay.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(overlay).toBeHidden();

  await disclosure.click();
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  await expect(disclosure).toBeInViewport();
  await expect(viewCards).toHaveCount(0);
  // Reopening reuses the summary already written.
  await disclosure.click();
  await expect(summary).toContainText('and 1 more.');
  expect(summaries).toHaveLength(1);
  await disclosure.click();

  expect((await sessions()).map(({ count }) => count).sort()).toEqual([2, 3]);
  await close(page);
  await page.getByRole('button', { name: 'Fit to content' }).click();
  await expect(page.locator('.react-flow__node-sticky[aria-label*="Being explored privately by you"]')).toHaveCount(5);
  await agent(page).click();
  await expect(strip(page)).toHaveText("You've selected 3 cards");
  await page.getByRole('button', { name: 'Open private session', exact: true }).click();
  await expect(page).toHaveURL(newerUrl);
  expect(creations).toHaveLength(2);

  await page.goto(originalUrl);
  await expect(page.getByRole('log').getByText(/The strongest objections:/)).toBeVisible();
  await close(page);
  await select(page, more);
  await launch(page).click();
  await choice(page).getByRole('button', { name: 'Add to open session' }).click();
  await expect(page).toHaveURL(originalUrl);
  await expect(strip(page)).toHaveText("You've selected 5 cards");

  const all = await sessions();
  expect(all.find(({ id }) => id === originalId)?.reservedNoteIds).toEqual(expect.arrayContaining(ids));
  expect(all.map(({ count }) => count).sort()).toEqual([3, 5]);
  const request = await page.request.post('/api/explorations', { headers, data: { boardId, explorationId: originalId, mode: 'new', noteIds: [ids[0]] } });
  expect(request.ok()).toBe(true);
  const created = await request.json();
  expect(created.reservedCount).toBe(1);
  expect(created.explorationId).not.toBe(originalId);
  expect((await sessions()).find(({ id }) => id === originalId)?.count).toBe(5);

  const transcript = Array.from({ length: 16 }, (_, i) => ({
    id: 'scroll-' + i, role: i % 2 ? 'assistant' : 'user',
    text: 'Conversation turn ' + i + '. ' + 'We reviewed the onboarding options and compared the tradeoffs. '.repeat(6),
  }));
  const saved = await page.request.post('/api/explorations/' + originalId + '/agent-messages', { headers, data: transcript });
  expect(saved.ok()).toBe(true);
  await page.reload();
  const conversation = page.locator('[aria-label="Conversation"]');
  await expect(conversation.getByText(/Conversation turn 15/)).toBeVisible();
  await conversation.hover();
  await page.mouse.wheel(0, 2400);
  await expect.poll(() => conversation.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(strip(page).getByRole('button', { name: /You've selected/ })).toBeInViewport();
  expect(errors).toEqual([]);
});

test('turn focus and card deletion keep the saved count consistent', async ({ page, browser }) => {
  const { boardId, boardUrl, headers } = await sample(page);
  const ids = await select(page, [first[0]]);
  await launch(page).click();
  await expect(strip(page)).toHaveText("You've selected 1 card");
  const id = page.url().split('/').at(-1)!;
  const other = await browser.newPage();
  try {
    await join(other, boardUrl, 'Board editor');
    const otherIds = await select(other, [more[0]]);
    const turn = await page.request.post('/api/explorations/' + id + '/messages', { headers, data: { content: 'What are the strongest objections?', noteIds: otherIds } });
    expect(turn.ok()).toBe(true);
    const reply = await turn.text();
    expect(reply).toContain('strongest objections');
    expect(reply).toContain('invite your flatmates');
    const saved = await page.request.get('/api/explorations/' + id, { headers });
    const { snapshot } = await saved.json() as Exploration;
    expect(snapshot.reservedNoteIds).toEqual(ids);
    expect(snapshot.focusedNotes).toBeUndefined();
    await expect(strip(page)).toHaveText("You've selected 1 card");

    await select(other, [first[0]]);
    await other.keyboard.press('Delete');
    await expect(other.locator('.react-flow__node-sticky').getByText(first[0], { exact: true })).toHaveCount(0);
    await expect(strip(page)).toHaveText('No cards selected');
    await expect(strip(page).getByRole('listitem')).toHaveCount(0);
    const response = await page.request.get('/api/boards/' + boardId + '/sessions', { headers });
    expect((await response.json()).sessions).toEqual([expect.objectContaining({ id, count: 0 })]);
  } finally {
    await other.close();
  }
});

test('locked decisions are grouped by the selected cards and update live', async ({ page, browser }) => {
  const { boardUrl } = await sample(page);
  await page.getByRole('button', { name: 'Fit to content' }).click();
  const scopes = ['Frame: three options', 'Restate the problem in your own words', 'What we know'];
  for (const title of scopes) {
    const lock = page.getByRole('button', { name: 'Lock a decision for ' + title, exact: true });
    await lock.locator('..').hover();
    await lock.click();
    await page.getByRole('button', { name: 'Lock decision', exact: true }).click();
  }
  await select(page, [more[2]]);
  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await page.getByRole('textbox', { name: 'Why (optional)' }).press('Enter');
  await select(page, [first[0]]);
  await launch(page).click();
  const relevant = page.getByRole('button', { name: 'Locked decisions that affect these cards 2' });
  await relevant.click();
  await expect(page.getByText(scopes[0], { exact: true })).toBeVisible();
  await expect(page.getByText(scopes[1], { exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Show 2 other locked decisions on this board' }).click();
  await expect(page.getByText(scopes[1], { exact: true })).toBeVisible();
  await expect(page.getByText(scopes[2], { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Hide 2 other locked decisions on this board' }).click();

  const other = await browser.newPage();
  try {
    await join(other, boardUrl, 'Dev');
    await select(other, [first[0]]);
    await other.getByRole('button', { name: 'Lock', exact: true }).click();
    await other.getByRole('textbox', { name: 'Why (optional)' }).press('Enter');
    const locked = page.getByRole('listitem').filter({ has: page.getByText(first[0], { exact: true }) });
    await expect(locked.getByText('New', { exact: true })).toBeVisible();
    await expect(page.getByText('Changed since you started, by Dev.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Locked decisions that affect these cards 3' })).toBeVisible();
  } finally {
    await other.close();
  }
});
