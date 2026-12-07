import { expect, test, type Browser, type Page } from '@playwright/test';

async function join(page: Page, url: string, name: string) {
  await page.goto(url);
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill(name);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
}

async function makeBoard(page: Page) {
  await join(page, '/', 'List Tester');
  await page.getByRole('button', { name: 'Start a new board' }).click();
  await expect(page.getByRole('application', { name: 'Board canvas' })).toBeVisible();
  await expect(page).toHaveURL(/\/b\/[\w-]+$/);
  return page.url();
}

const list = (page: Page) => page.getByRole('region', { name: 'Boards you opened' });

test('the bin asks first, Cancel keeps the board, Delete removes it for everyone', async ({ page, browser }: { page: Page; browser: Browser }) => {
  const boardUrl = await makeBoard(page);
  await page.goto('/');
  await expect(list(page).getByRole('link')).toHaveCount(1);

  // Cancel changes nothing.
  await page.getByRole('button', { name: /^Delete / }).click();
  await expect(page.getByText('Delete this board?')).toBeVisible();
  await expect(page.getByText(/deleted for everyone/)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('Delete this board?')).toBeHidden();
  await expect(list(page).getByRole('link')).toHaveCount(1);

  // A second person is on the board by its link.
  const other = await browser.newContext();
  const guest = await other.newPage();
  await join(guest, boardUrl, 'Guest');
  await expect(guest.getByRole('application', { name: 'Board canvas' })).toBeVisible();

  // Delete for real.
  await page.getByRole('button', { name: /^Delete / }).click();
  await page.getByRole('button', { name: 'Delete board' }).click();
  await expect(list(page)).toHaveCount(0);
  await page.reload();
  await expect(list(page)).toHaveCount(0);

  // The link is dead for the owner and for the guest, who loses the live board.
  await page.goto(boardUrl);
  await expect(page.getByText('This board was not found')).toBeVisible();
  await guest.reload();
  await expect(guest.getByText('This board was not found')).toBeVisible();
  await other.close();
});

test('someone who did not make the board can only remove it from their own list', async ({ page, browser }: { page: Page; browser: Browser }) => {
  const boardUrl = await makeBoard(page);
  const other = await browser.newContext();
  const guest = await other.newPage();
  await join(guest, boardUrl, 'Guest');
  await expect(guest.getByRole('application', { name: 'Board canvas' })).toBeVisible();
  const boardId = boardUrl.split('/').at(-1);
  await expect.poll(() => guest.evaluate((id) => {
    const account = JSON.parse(localStorage.getItem('sem-profile-v1') ?? '{}');
    return account.state?.recent?.some((board: { id: string }) => board.id === id) ?? false;
  }, boardId)).toBe(true);
  await guest.goto('/');
  await expect(list(guest).getByRole('link')).toHaveCount(1);

  // The menu says it will not delete the board, so the owner's copy survives.
  await guest.getByRole('button', { name: /^Remove / }).click();
  await expect(guest.getByText('Remove from your list?')).toBeVisible();
  await guest.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(list(guest)).toHaveCount(0);

  await page.goto(boardUrl);
  await expect(page.getByRole('application', { name: 'Board canvas' })).toBeVisible();
  await other.close();
});
