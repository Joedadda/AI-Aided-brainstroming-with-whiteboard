import { expect, test, type Page } from '@playwright/test';

// Draft chat (10 Dec): talk to the Agent while reviewing a board draft. It changes the draft at once
// (with Undo) and sends board changes to the planner, which shows the usual "Change the board?" card.

async function openDraft(page: Page) {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Draft Chatter');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();
  await page.getByRole('button', { name: 'Build a board', exact: true }).click();
  await page.getByRole('textbox', { name: 'Add context' }).fill([
    'The marketing team is moving to an enterprise first plan for the new year.',
    'The website needs ten industry pages live by the first week of January.',
    'Events: twelve roadshows in Q1 across Indian cities, about fifty people each.',
    'Case studies need a pipeline of twenty to thirty names managed like sales.',
    'Disha will build the case study pipeline with sales by Friday.',
  ].map((l) => `- ${l}`).join('\n'));
  await page.getByRole('button', { name: /^Kind: (Text|Meeting)/ }).click();
  await page.getByRole('menuitem', { name: 'Meeting' }).click();
  await page.getByRole('button', { name: 'Add and build notes' }).click();
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: /^Session from/ });
  await expect(sheet).toBeVisible();
  return sheet;
}

test('the Agent answers about the draft, unticks a section on request, and Undo puts it back', async ({ page }, info) => {
  const sheet = await openDraft(page);
  const chat = sheet.getByRole('complementary', { name: 'Chat with the Agent about this draft' });
  const input = chat.getByRole('textbox', { name: 'Message the Agent about this draft' });
  const log = chat.getByRole('log', { name: 'Draft chat messages' });

  // A section whose name has a word the offline stand-in can match on.
  const names = await sheet.getByRole('region').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') ?? ''));
  const name = names.find((n) => n.split(/\s+/).some((w) => w.replace(/[^\p{L}\p{N}]/gu, '').length > 3) && !/^Next steps/.test(n) && !['Problem', 'Notes', 'Decisions'].includes(n))!;
  expect(name).toBeTruthy();
  const all = sheet.getByRole('checkbox', { name: `Include all of ${name}`, exact: true });
  await expect(all).toBeChecked();

  // A question changes nothing.
  await input.click();
  await input.fill('What is this about?');
  await chat.getByRole('button', { name: 'Send to the Agent' }).click();
  await expect(log.getByRole('article', { name: 'Agent' })).toContainText('This draft has');
  await expect(log.getByRole('status')).toHaveCount(0);
  await expect(all).toBeChecked();

  // A clear request unticks the section straight away, says so, and offers Undo.
  await input.fill(`Remove the ${name} section, we do not need it`);
  await input.press('Enter');
  await expect(log.getByRole('status')).toContainText(`in “${name}”`);
  await expect(all).not.toBeChecked();
  await page.screenshot({ path: info.outputPath('draft-chat-removed.png') });
  await log.getByRole('button', { name: 'Undo' }).click();
  await expect(all).toBeChecked();
  await expect(log.getByRole('status')).toContainText('Undone.');
  await expect(log.getByRole('button', { name: 'Undo' })).toHaveCount(0);

  // Remove it again, close, reopen: the chat and the unticked section are still there.
  await input.fill(`Drop ${name}`);
  await input.press('Enter');
  await expect(all).not.toBeChecked();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('checkbox', { name: `Include all of ${name}`, exact: true })).not.toBeChecked();
  await expect(log.getByText('What is this about?')).toBeVisible();
  await expect(log.getByRole('status')).toHaveCount(2);

  // Add to board places only what is still ticked: no section called that on the board.
  await sheet.getByRole('button', { name: 'Add to board' }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole('button', { name: 'Fit to content' }).click();
  await expect(page.locator('.sticky-note').first()).toBeVisible();
  await expect(page.locator('.react-flow__node-section').filter({ hasText: name })).toHaveCount(0);
});

test('a vague request asks which part instead of changing anything', async ({ page }) => {
  const sheet = await openDraft(page);
  const chat = sheet.getByRole('complementary', { name: 'Chat with the Agent about this draft' });
  const before = await sheet.getByRole('checkbox', { checked: true }).count();
  await chat.getByRole('textbox', { name: 'Message the Agent about this draft' }).fill('Remove the weak ones');
  await chat.getByRole('button', { name: 'Send to the Agent' }).click();
  await expect(chat.getByRole('article', { name: 'Agent' })).toContainText('Which part should go?');
  await expect(sheet.getByRole('checkbox', { checked: true })).toHaveCount(before);
});

test('the Agent adds a note to the draft, and a board request comes back as a card that changes the board', async ({ page }) => {
  const sheet = await openDraft(page);
  const chat = sheet.getByRole('complementary', { name: 'Chat with the Agent about this draft' });
  const input = chat.getByRole('textbox', { name: 'Message the Agent about this draft' });
  const log = chat.getByRole('log', { name: 'Draft chat messages' });

  // Into the draft: the new note is ticked and counted.
  const footer = sheet.locator('footer');
  const before = Number((await footer.textContent())!.match(/Adds (\d+) note/)![1]);
  await input.fill('Add a note: Ask three customers about pricing');
  await input.press('Enter');
  await expect(log.getByRole('status')).toContainText('Added 1 note');
  await expect(footer).toContainText(`Adds ${before + 1} notes`);

  // Onto the board: nothing changes until Apply plan.
  await input.fill('Can you add a note on the board: Offer a free trial for a month');
  await input.press('Enter');
  const card = log.getByRole('heading', { name: 'Change the board?' });
  await expect(card).toBeVisible();
  await expect(page.locator('.sticky-note').filter({ hasText: 'Offer a free trial for a month' })).toHaveCount(0);
  await log.getByRole('button', { name: 'Apply plan' }).click();
  // Two Undo buttons now: the draft change, and the board change under the card.
  await expect(log.getByRole('button', { name: 'Undo' })).toHaveCount(2);
  await expect(page.locator('.sticky-note').filter({ hasText: 'Offer a free trial for a month' })).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath('draft-chat-board.png') });
  // The draft was not touched by the board change, and stays open.
  await expect(footer).toContainText(`Adds ${before + 1} notes`);
  await expect(sheet).toBeVisible();

  // Add to board also places the note the Agent added to the draft.
  await sheet.getByRole('button', { name: 'Add to board' }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole('button', { name: 'Fit to content' }).click();
  await expect(page.locator('.sticky-note').filter({ hasText: 'Ask three customers about pricing' })).toHaveCount(1);
});
