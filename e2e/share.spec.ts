import { expect, test, type Page } from '@playwright/test';

// Sharing a report or decision (user, 10 Dec): Share opens a fresh chat with the AI beside the version to
// share; the person leaves things out or rewords, then shares. Each shared version has its own link and
// stays listed under the report or decision. Runs on the offline AI (MOCK_AI=1).

async function openExample(page: Page) {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Share Tester');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'See a finished example' }).click();
  await expect(page.locator('.react-flow__node[data-id="reports"]')).toBeVisible();
  const rail = page.getByRole('navigation', { name: 'Sidebar panels' });
  await rail.getByRole('button', { name: 'Reports and decisions', exact: true }).click();
  return page.getByRole('region', { name: 'Reports and decisions' });
}

test('share a report: change it in the chat, undo, share, and find the version and its link', async ({ page, browser }) => {
  const panel = await openExample(page);
  await panel.getByRole('button', { name: /^Open report / }).first().click();
  const versions = page.getByRole('region', { name: /^Shared versions/ });
  await expect(versions.getByText('Not shared yet.', { exact: false })).toBeVisible();

  // Share sits at the right end of the top bar, Lock as decision stays at the left (user, 10 Dec).
  const shareBox = (await page.getByRole('button', { name: 'Share', exact: true }).boundingBox())!;
  const lockBox = (await page.getByRole('button', { name: 'Lock as decision' }).boundingBox())!;
  const width = page.viewportSize()!.width;
  expect(width - (shareBox.x + shareBox.width)).toBeLessThan(48);
  expect(lockBox.x).toBeLessThan(width / 4);
  await page.screenshot({ path: test.info().outputPath('report-bar.png'), clip: { x: 0, y: 0, width, height: 120 } });

  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Share this report' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('Starting from the report as it is on the board.', { exact: false })).toBeVisible();
  const preview = sheet.getByTestId('share-preview');
  const headings = await preview.getByRole('heading', { level: 3 }).allTextContents();
  expect(headings.length).toBeGreaterThan(1);
  const cut = headings.at(-1)!;

  // Leave a section out: it goes from the version at once, with a line and Undo under the reply.
  const input = sheet.getByRole('textbox', { name: 'Message the AI about sharing this report' });
  await input.fill(`Leave out the ${cut} section`);
  await input.press('Enter');
  await expect(sheet.getByText(`Removed “${cut}”.`)).toBeVisible();
  await expect(preview.getByRole('heading', { level: 3, name: cut, exact: true })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(preview.getByRole('heading', { level: 3, name: cut, exact: true })).toBeVisible();
  await expect(sheet.getByText(`Removed “${cut}”. Undone.`)).toBeVisible();

  await input.fill(`Leave out the ${cut} section`);
  await input.press('Enter');
  await expect(preview.getByRole('heading', { level: 3, name: cut, exact: true })).toHaveCount(0);

  // Share: the footer says which version it is and gives the link.
  await sheet.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(sheet.getByText('Version 1 shared. Anyone with the link can read it.')).toBeVisible();
  const link = await sheet.getByRole('textbox', { name: 'Link to this version' }).inputValue();
  expect(link).toMatch(/\/s\/[a-z0-9]{12}$/);
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(sheet).toHaveCount(0);

  // The version is listed under the report, and opens to show what was shared.
  const row = versions.getByRole('button', { name: /Version 1/ });
  await expect(row).toHaveAttribute('aria-expanded', 'false');
  await expect(versions.getByText('Shared by you', { exact: false })).toBeVisible();
  await row.click();
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  await expect(versions.getByRole('heading', { name: cut, exact: true })).toHaveCount(0);
  await expect(versions.getByRole('heading', { level: 4 }).first()).toBeVisible();

  // Share again starts from the last shared version.
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(sheet.getByText('Starting from version 1, the last one shared.', { exact: false })).toBeVisible();
  await expect(sheet.getByTestId('share-preview').getByRole('heading', { level: 3, name: cut, exact: true })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(sheet).toHaveCount(0);

  // Someone with only the link, and no profile, sees that version and nothing of the board.
  const outsider = await browser.newContext();
  const other = await outsider.newPage();
  await other.goto(link);
  await expect(other.getByText('Shared report', { exact: true })).toBeVisible();
  await expect(other.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(other.getByRole('heading', { level: 2, name: cut, exact: true })).toHaveCount(0);
  await expect(other.getByText('Version 1, shared by Share Tester', { exact: false })).toBeVisible();
  await expect(other.getByRole('textbox', { name: 'Your name on the board' })).toHaveCount(0);
  await outsider.close();
});

test('share a decision from a starter, and a wrong link says so', async ({ page }) => {
  const panel = await openExample(page);
  await panel.getByRole('article').first().getByRole('link').click();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Share this decision' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Make it shorter', exact: true }).click();
  await expect(sheet.getByText('Made it shorter', { exact: false })).toBeVisible();
  await sheet.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(sheet.getByText('Version 1 shared.', { exact: false })).toBeVisible();
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  const versions = page.getByRole('region', { name: /^Shared versions/ });
  await expect(versions.getByRole('button', { name: /Version 1/ })).toBeVisible();

  await page.goto('/s/doesnotexist1');
  await expect(page.getByRole('heading', { name: 'This shared page was not found' })).toBeVisible();
});

test('the share sheet fits a phone: version above, chat below, nothing wider than the screen', async ({ page }) => {
  // Reach the report at desktop width, where the sidebar sits beside the board, then go to phone width.
  const panel = await openExample(page);
  await panel.getByRole('button', { name: /^Open report / }).first().click();
  await expect(page).toHaveURL(/\/report\//);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Share this report' });
  await expect(sheet.getByRole('textbox', { name: 'Message the AI about sharing this report' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Share', exact: true })).toBeInViewport();
  const widest = await sheet.evaluate((el) => Math.max(...[...el.querySelectorAll('*')].map((e) => e.getBoundingClientRect().right)));
  expect(widest).toBeLessThanOrEqual(376);
  const preview = await sheet.getByTestId('share-preview').boundingBox();
  const chat = await sheet.getByRole('complementary').boundingBox();
  expect(chat!.y).toBeGreaterThan(preview!.y);
  await page.screenshot({ path: test.info().outputPath('share-sheet-phone.png') });
});

test('closing with unshared changes asks first', async ({ page }) => {
  const panel = await openExample(page);
  await panel.getByRole('button', { name: /^Open report / }).first().click();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Share this report' });
  await sheet.getByRole('button', { name: 'Make it shorter', exact: true }).click();
  await expect(sheet.getByText('Made it shorter', { exact: false })).toBeVisible();
  let asked = '';
  page.once('dialog', (d) => {
    asked = d.message();
    void d.dismiss();
  });
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  expect(asked).toContain('Close without sharing?');
  await expect(sheet).toBeVisible();
  page.once('dialog', (d) => void d.accept());
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
});
