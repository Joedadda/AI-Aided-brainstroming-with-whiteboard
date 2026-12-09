import { expect, test, type Page } from '@playwright/test';
import { clickExposedBoard } from './board-helpers.ts';

async function openCase(page: Page) {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Agent Tester');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'More demo boards' }).click();
  await page.getByRole('button', { name: 'Start a sample case' }).click();
  await expect(page.getByRole('application', { name: 'Board canvas' })).toBeVisible();
}

async function openAgent(page: Page) {
  await page.getByRole('button', { name: 'Agent', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Message the Agent' })).toBeVisible();
}

async function send(page: Page, text: string) {
  await page.getByRole('textbox', { name: 'Message the Agent' }).fill(text);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
}

// Regression: after the 26 Nov merge of the sidebar and the private canvas, only messages that
// started with a few keywords reached the board agent. Everything else was plain chat and changed nothing.
for (const request of [
  'Can you add a note: Offer a free trial for a month',
  'Please add a note: Offer a free trial for a month',
  'I want you to add a note: Offer a free trial for a month',
]) {
  test(`"${request}" becomes a board plan the person can apply`, async ({ page }) => {
    await openCase(page);
    await openAgent(page);
    await send(page, request);
    await expect(page.getByRole('button', { name: 'Apply plan' })).toBeVisible();
    await page.getByRole('button', { name: 'Apply plan' }).click();
    await expect(page.getByText('Offer a free trial for a month', { exact: true }).first()).toBeVisible();
  });
}

// 7 Dec: "No this seems fine. Can you add it to the board as notes?" went to plain chat because the
// request was not the first sentence, and the reply said it could not add notes.
test('a board request after an opening sentence still becomes a plan', async ({ page }) => {
  await openCase(page);
  await openAgent(page);
  await send(page, 'No, this seems fine. Can you add a note: Offer a free trial for a month');
  await expect(page.getByRole('heading', { name: 'Change the board?' })).toBeVisible();
  await page.getByRole('button', { name: 'Apply plan' }).click();
  await expect(page.getByText('Offer a free trial for a month', { exact: true }).first()).toBeVisible();
});

// When the text check misses a board request, the server's turn check hands it back and the chat
// sends the same words to the planner. Nothing is saved as a chat reply.
test('a board request the server spots is planned, not answered', async ({ page }) => {
  await openCase(page);
  await openAgent(page);
  await page.route(/\/api\/explorations\/[^/]+\/messages$/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'event: done\ndata: {"handoff":"board"}\n\n' }));
  const planned = page.waitForRequest((request) => request.method() === 'POST' && /\/api\/boards\/[^/]+\/agent/.test(request.url()));
  await send(page, 'That list works for me, so add: Offer a free trial for a month');
  await planned;
  await expect(page.getByRole('heading', { name: 'Change the board?' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Message the Agent' })).toHaveValue('');
  await page.getByRole('button', { name: 'Apply plan' }).click();
  await expect(page.getByText('Offer a free trial for a month', { exact: true }).first()).toBeVisible();
});

test('a plain question stays a chat reply and offers no plan', async ({ page }) => {
  await openCase(page);
  await openAgent(page);
  await send(page, 'What are the strongest objections?');
  await expect(page.getByRole('log').getByText(/The strongest objections:/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Apply plan' })).toHaveCount(0);
});

test('selecting a section updates the Agent and scopes the next question', async ({ page }) => {
  await openCase(page);
  await openAgent(page);
  await page.getByRole('button', { name: 'Fit to content' }).click();
  const section = page.locator('.react-flow__node-section[data-id="s-frame"]');
  await section.locator('.section-handle svg').first().click();
  await expect(section).toHaveClass(/\bselected\b/);
  await expect(page.getByText('Working on: 1 selected section', { exact: true })).toBeInViewport();

  const sent = page.waitForRequest((request) =>
    request.method() === 'POST' && /\/api\/explorations\/[^/]+\/messages$/.test(request.url()));
  await send(page, 'What are the strongest objections?');
  expect((await sent).postDataJSON()).toMatchObject({ sectionIds: ['s-frame'] });
  const log = page.getByRole('log');
  await expect(log.getByText(/Using 1 selected section \(“Frame: three options”\) and 3 selected cards/)).toBeVisible();
  await expect(log.getByText(/The strongest objections:/)).toBeVisible();
  await expect(log.getByText(/Cut onboarding from six steps to three/)).toBeVisible();

  const empty = page.locator('.react-flow__node-section[data-id="s-restate"]');
  await empty.locator('.section-handle svg').first().click();
  await expect(empty).toHaveClass(/\bselected\b/);
  await send(page, 'What is missing here?');
  await expect(log.getByText(/Using 1 selected section \(“Restate the problem in your own words”\)\./)).toBeVisible();
  await expect(page.getByText('Working on: 1 selected section', { exact: true })).toBeInViewport();

  await clickExposedBoard(page, 8, 8);
  await expect(page.getByText('Working on: the whole board')).toBeInViewport();
});

test('the full chat proposes a change inline and Discard leaves the board as it was', async ({ page }, testInfo) => {
  await openCase(page);
  await openAgent(page);
  await page.getByRole('button', { name: 'Open private session' }).click();
  const chat = page.getByRole('region', { name: 'Chat with the AI' });
  const input = chat.getByRole('textbox', { name: 'Message the Agent' });
  const note = 'Offer a free trial for a month';
  await input.fill('Could we add a note: ' + note);
  await expect(page.getByRole('button', { name: 'Plan board changes' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  const proposal = page.getByRole('log').getByRole('article', { name: 'Agent' }).filter({
    has: page.getByRole('heading', { name: 'Change the board?' }),
  });
  await expect(proposal.getByRole('button', { name: 'Apply plan' })).toBeEnabled();
  const noteField = proposal.getByRole('textbox', { name: 'Text of the new note' });
  await expect(noteField).toBeHidden();
  await expect(proposal).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('proposal-collapsed.png'), animations: 'disabled' });
  const details = proposal.getByText('Plan details', { exact: true });
  await details.press('Enter');
  await expect(noteField).toHaveValue(note);
  await page.screenshot({ path: testInfo.outputPath('proposal-expanded.png'), animations: 'disabled' });
  await details.click();
  await expect(noteField).toBeHidden();

  await send(page, 'What are the strongest objections?');
  await expect(chat.getByRole('log').getByRole('article', { name: 'Agent' }).last()).toContainText('The strongest objections:');
  await expect(proposal).toBeVisible();
  await proposal.getByRole('button', { name: 'Discard' }).click();
  await expect(proposal).toBeHidden();
  await page.getByRole('button', { name: 'Close session' }).click();
  await expect(page.getByRole('application', { name: 'Board canvas' }).getByText(note, { exact: true })).toHaveCount(0);
});

// Reply formatting review, 6 Dec: replies used to render as one pre-wrapped paragraph, and a long
// reply opened at its last line.
test('a reply shows its numbered points as a list and opens at its first line', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await openCase(page);
  await openAgent(page);
  await send(page, 'What are the strongest objections?');
  const reply = page.getByRole('log').getByRole('article', { name: 'Agent' }).last();
  await expect(reply.getByText('The strongest objections:', { exact: true })).toBeVisible();
  const items = reply.locator('ol > li');
  await expect(items).toHaveCount(3);
  await expect(items.first()).not.toContainText('1.');
  await page.waitForTimeout(300);
  const view = await reply.locator('xpath=ancestor::*[@aria-label="Conversation"][1]').boundingBox();
  const box = await reply.boundingBox();
  expect(view && box && box.y >= view.y - 1, `reply top ${box?.y}, view top ${view?.y}`).toBe(true);
});

test('a reply that goes against a locked decision shows the warning apart from the answer', async ({ page }) => {
  await openCase(page);
  await openAgent(page);
  const text = 'This goes against a locked decision: "No reminders before week two".\nSend a nudge on day three.\n\n- It reaches people who stalled.';
  await page.route(/\/api\/explorations\/[^/]+\/messages$/, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const now = Date.now();
    const done = { userMessage: { id: `u${now}`, role: 'user', text: 'Should we nudge?', at: now }, reply: { id: `a${now}`, role: 'assistant', text, at: now } };
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: `event: done\ndata: ${JSON.stringify(done)}\n\n` });
  });
  await send(page, 'Should we nudge?');
  const reply = page.getByRole('log').getByRole('article', { name: 'Agent' }).last();
  const warning = reply.locator('p', { hasText: 'This goes against a locked decision' });
  await expect(warning).toBeVisible();
  await expect(warning).not.toContainText('Send a nudge');
  await expect(warning.locator('svg')).toHaveCount(1);
  const [warn, body] = await Promise.all([
    warning.evaluate((el) => getComputedStyle(el).color),
    reply.getByText('Send a nudge on day three.').evaluate((el) => getComputedStyle(el).color),
  ]);
  expect(warn).not.toBe(body);
});

test('the Agent searches the web when asked and lists its sources under the reply', async ({ page }) => {
  await openCase(page);
  await openAgent(page);
  const found = page.waitForResponse((r) => /\/api\/explorations\/[^/]+\/messages$/.test(r.url()));
  await send(page, 'Search the web for how other expense apps handle onboarding');
  await found;
  const sources = page.getByRole('region', { name: 'Web sources' });
  await expect(sources).toBeVisible();
  await expect(sources.getByRole('link').first()).toHaveAttribute('href', /^https:\/\//);
  await expect(sources.getByText('W1', { exact: true })).toBeVisible();
  // The searched reply is saved with its sources: they are still there after a reload.
  await page.reload();
  await openAgent(page);
  await expect(page.getByRole('region', { name: 'Web sources' })).toBeVisible();
});

test('a question that needs no outside facts does not search', async ({ page }) => {
  await openCase(page);
  await openAgent(page);
  await send(page, 'What are the strongest objections?');
  await expect(page.getByRole('log').getByText(/The strongest objections:/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Web sources' })).toHaveCount(0);
});

test('the Agent rewords a selected note, shows before and after, and one undo puts it back', async ({ page }) => {
  const original = 'Option A. Cut onboarding from six steps to three.';
  const shorter = 'Option A. Cut onboarding from six steps to';
  await openCase(page);
  await page.getByRole('button', { name: 'Fit to content' }).click();
  await page.getByText(original, { exact: true }).click();
  await openAgent(page);
  await send(page, 'Shorten this note');
  const proposal = page.getByRole('log').getByRole('article', { name: 'Agent' }).filter({
    has: page.getByRole('heading', { name: 'Change the board?' }),
  });
  await expect(proposal.getByRole('button', { name: 'Apply plan' })).toBeVisible();
  await expect(proposal.getByRole('heading', { name: 'New wording' })).toBeHidden();
  await proposal.getByText('Plan details', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'New wording' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'New wording of the note' })).toHaveValue(shorter);
  await page.getByRole('button', { name: 'Apply plan' }).click();
  await expect(page.getByText(shorter, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(original, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'View Changes', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'View Changes', exact: true }).click();
  await expect(page.locator('.changed-flash').filter({ hasText: shorter })).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByText(original, { exact: true }).first()).toBeVisible();
});
