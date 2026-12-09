import { expect, test, type Page } from '@playwright/test';

// User, 10 Dec: locked notes are not decisions. They are listed in Overview, keep their lock in private
// chats, and stay out of Reports and decisions. Decisions are scrapped and restored, not unlocked.

const noteA = 'Option A. Cut onboarding from six steps to three.';
const noteB = 'Option B. Add reminders and streaks to bring people back.';

async function sample(page: Page) {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Lock tester');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'More demo boards' }).click();
  await page.getByRole('button', { name: 'Start a sample case' }).click();
  await expect(page).toHaveURL(/\/b\/[\w-]+$/);
  await page.getByRole('button', { name: 'Fit to content' }).click();
}

async function lock(page: Page, text: string) {
  await page.locator('.react-flow__node-sticky').getByText(text, { exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Sticky note text' });
  if (await editor.isVisible()) await editor.press('Escape');
  await page.locator('.react-flow__node-toolbar').getByRole('button', { name: 'Lock', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Lock', exact: true }).click();
  await expect(page.locator('.sticky-note').filter({ hasText: text }).locator('.lock-corner')).toBeVisible();
}

test('locked notes are listed in Overview and kept out of the decisions', async ({ page }) => {
  await sample(page);
  await lock(page, noteA);
  await lock(page, noteB);

  const rail = page.getByRole('navigation', { name: 'Sidebar panels' });
  const overview = page.getByRole('region', { name: 'Overview' });
  if (!(await overview.isVisible())) await rail.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(overview.getByRole('heading', { name: 'Locked notes 2' })).toBeVisible();
  await expect(overview.getByRole('button', { name: new RegExp(noteA.replace(/\./g, '\\.')) })).toBeVisible();
  await expect(overview.getByRole('button', { name: new RegExp(noteB.replace(/\./g, '\\.')) })).toBeVisible();

  await rail.getByRole('button', { name: 'Reports and decisions', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Reports and decisions' });
  await expect(panel.getByRole('heading', { level: 3, name: /^Decisions/ })).toBeVisible();
  await expect(panel.getByRole('article').filter({ hasText: noteA })).toHaveCount(0);
  await expect(panel.getByRole('article').filter({ hasText: noteB })).toHaveCount(0);
});

test('a decision is scrapped into Scrapped and restored, in the sidebar and on the board', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Lock tester');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'See a finished example' }).click();
  await expect(page).toHaveURL(/\/b\/[\w-]+$/);
  const rail = page.getByRole('navigation', { name: 'Sidebar panels' });
  await rail.getByRole('button', { name: 'Reports and decisions', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Reports and decisions' });
  await expect(panel.getByRole('button', { name: /^(Unlock|Lock again)$/ })).toHaveCount(0);
  const first = panel.getByRole('article').first();
  const title = (await first.getByRole('link').textContent())!;
  const heading = panel.getByRole('heading', { level: 3, name: /^Decisions/ });
  const before = Number((await heading.textContent())!.replace(/\D/g, ''));
  // Scrap is red (user, 10 Dec): --color-danger.
  await expect(first.getByRole('button', { name: 'Scrap', exact: true })).toHaveCSS('color', 'rgb(169, 48, 45)');
  await first.getByRole('button', { name: 'Scrap', exact: true }).click();
  await expect(heading).toHaveText(`Decisions ${before - 1}`);

  const scrapped = panel.getByRole('button', { name: /^Scrapped/ });
  await expect(scrapped).toHaveAttribute('aria-expanded', 'false');
  const row = panel.getByRole('article', { name: `Scrapped decision: ${title}` });
  await expect(row).toBeHidden();
  await scrapped.click();
  await expect(row).toBeVisible();

  // The board's Decisions card has the same Scrapped list.
  const card = page.locator('.react-flow__node[data-id="decision"]');
  await card.getByRole('button', { name: /^Scrapped/ }).click();
  await expect(card.getByRole('article', { name: `Scrapped decision: ${title}` })).toBeVisible();

  await row.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(heading).toHaveText(`Decisions ${before}`);
  await expect(panel.getByRole('article', { name: `Decision: ${title}` })).toBeVisible();
  await expect(card.getByRole('article', { name: `Decision: ${title}` }).getByRole('button', { name: 'Scrap', exact: true })).toBeVisible();
});

test('a locked note keeps its lock in a private chat', async ({ page }) => {
  await sample(page);
  await lock(page, noteA);
  await page.locator('.react-flow__node-sticky').getByText(noteA, { exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Sticky note text' });
  if (await editor.isVisible()) await editor.press('Escape');
  await page.locator('.react-flow__node-sticky').getByText(noteB, { exact: true }).click({ modifiers: ['Shift'] });
  await expect(page.locator('.react-flow__node-sticky.selected')).toHaveCount(2);
  await page.getByRole('button', { name: 'Explore privately', exact: true }).click();
  const strip = page.getByTestId('selected-cards-bar');
  await expect(page.getByTestId('selected-cards-count')).toHaveText('Working from 2 cards');
  await expect(strip.getByRole('button', { name: /^Option A\. Cut onboarding.*, locked$/ })).toBeVisible();
  await expect(strip.getByRole('button', { name: noteB, exact: true })).toBeVisible();
  await strip.getByRole('button', { name: /^Option A\. Cut onboarding.*, locked$/ }).click();
  const dialog = page.getByRole('dialog', { name: /Selected cards/ });
  await expect(dialog.locator('.sticky-note').filter({ hasText: noteA }).locator('.lock-corner')).toBeVisible();
  await expect(dialog.locator('.sticky-note').filter({ hasText: noteB }).locator('.lock-corner')).toHaveCount(0);
  await page.keyboard.press('Escape');

  // "N locked decisions" opens every decision in force, the ones on the selected cards first (user, 10 Dec).
  const locks = strip.getByRole('button', { name: /^\d+ locked decisions?$/ });
  await expect(locks).toHaveAttribute('aria-expanded', 'false');
  await locks.click();
  await expect(locks).toHaveAttribute('aria-expanded', 'true');
  const list = page.getByTestId('locked-decisions');
  await expect(strip.getByRole('list', { name: 'Locked decisions' })).toBeVisible();
  const rows = list.getByRole('listitem');
  expect(await rows.count()).toBe(Number((await locks.textContent())!.match(/\d+/)![0]));
  await expect(rows.first()).toContainText(noteA);
  await expect(rows.first()).toContainText('Locked note, on your cards. Locked by you');
  await page.screenshot({ path: test.info().outputPath('private-chat-locked-decisions.png'), animations: 'disabled' });
  await locks.click();
  await expect(strip.getByRole('list', { name: 'Locked decisions' })).toHaveCount(0);
});
