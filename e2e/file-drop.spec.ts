import { expect, test, type Page } from '@playwright/test';

async function startBoard(page: Page) {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('File drop tester');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();
  await expect(page.locator('.board-canvas')).toBeVisible();
}

const file = (name: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('Some notes for the board.') });

test('a file drag shows the window drop state and queues once in board Context', async ({ page }) => {
  await startBoard(page);
  const board = page.locator('.board-canvas');
  const dropState = page.locator('.file-drop');
  const appHeader = page.getByRole('banner');
  const dataTransfer = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['Some notes'], 'board-notes.txt', { type: 'text/plain' }));
    return transfer;
  });

  await expect(dropState).toBeHidden();
  await appHeader.dispatchEvent('dragenter', { dataTransfer });
  await expect(dropState).toBeVisible();
  await expect(dropState).toContainText('Add to board context');
  await appHeader.evaluate((header, transfer) => {
    header.dispatchEvent(new DragEvent('dragleave', { bubbles: true, dataTransfer: transfer, relatedTarget: document.querySelector('.board-canvas') }));
  }, dataTransfer);
  await expect(dropState).toHaveAttribute('data-active', 'true');

  await board.dispatchEvent('dragleave', { dataTransfer });
  await expect(dropState).toBeHidden();
  await board.dispatchEvent('dragenter', { dataTransfer });
  await expect(dropState).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dropState).toBeHidden();
  await board.dispatchEvent('dragenter', { dataTransfer });
  await expect(dropState).toBeVisible();
  await page.mouse.move(800, 400);
  await expect(dropState).toBeHidden();

  await board.drop({ files: [file('board-notes.txt'), file('research.txt')] });
  await expect(dropState).toBeHidden();
  const context = page.getByRole('region', { name: 'Context', exact: true });
  await expect(context.getByRole('button', { name: 'Remove board-notes.txt attachment' })).toHaveCount(1);
  await expect(context.getByRole('button', { name: 'Remove research.txt attachment' })).toHaveCount(1);
  await expect(context.getByRole('button', { name: /^Added context/ })).toHaveCount(0);

  const suggestion = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.setData('application/x-suggestion', '{}');
    return transfer;
  });
  await board.dispatchEvent('dragenter', { dataTransfer: suggestion });
  await expect(dropState).toBeHidden();
});

test('a file dropped anywhere with Agent open stays in that private composer', async ({ page }) => {
  await startBoard(page);
  await page.getByRole('button', { name: 'Agent', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add files' })).toBeEnabled();
  const header = page.getByRole('banner');
  await header.drop({ files: file('private-notes.txt') });
  const queued = page.getByRole('list', { name: 'Context to add when you send' });
  await expect(queued.getByRole('button', { name: 'Remove private-notes.txt attachment' })).toBeVisible();
  await page.getByRole('button', { name: 'Context', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Add context' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove private-notes.txt attachment' })).toBeHidden();

  await page.getByRole('button', { name: 'Agent', exact: true }).click();
  await page.getByRole('button', { name: 'Open private session', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add files' })).toBeEnabled();
  await header.drop({ files: file('session-notes.txt') });
  await expect(queued.getByRole('button', { name: 'Remove session-notes.txt attachment' })).toBeVisible();
  await expect(page.locator('.file-drop')).toBeHidden();
});
