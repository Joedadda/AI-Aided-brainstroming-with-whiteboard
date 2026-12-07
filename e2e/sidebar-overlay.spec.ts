import { expect, test } from '@playwright/test';

test('opening, resizing and closing the sidebar leaves the board in place', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Sidebar Tester');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();

  const canvas = page.getByRole('application', { name: 'Board canvas' });
  const card = page.getByTestId('rf__node-board-problem');
  const panel = page.locator('#board-panel');
  const context = page.getByRole('navigation', { name: 'Sidebar panels' }).getByRole('button', { name: 'Context', exact: true });
  const settled = () => expect(page.locator('html')).not.toHaveAttribute('data-sidebar-transition', '');
  const geometry = async () => ({ canvas: await canvas.boundingBox(), card: await card.boundingBox() });

  await expect(card).toBeVisible();
  await page.getByRole('button', { name: 'Fold the sidebar' }).click();
  await expect(panel).toBeHidden();
  await settled();
  const before = await geometry();

  await context.click();
  await expect(panel).toBeVisible();
  await settled();
  expect(await geometry()).toEqual(before);

  const handle = page.getByRole('separator', { name: 'Resize the sidebar' });
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + 40;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 64, y, { steps: 4 });
  await page.mouse.up();
  await expect(handle).toHaveAttribute('aria-valuenow', '364');
  expect(await geometry()).toEqual(before);

  await context.click();
  await expect(panel).toBeHidden();
  await settled();
  expect(await geometry()).toEqual(before);
});
