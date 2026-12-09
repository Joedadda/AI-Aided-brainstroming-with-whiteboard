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

test('Overview keeps the shared question visible as the board pans', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Sidebar Tester');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();

  const panel = page.locator('#board-panel');
  const sidebarQuestion = panel.getByRole('textbox', { name: 'Problem', exact: true });
  const card = page.getByTestId('rf__node-board-problem');
  const boardQuestion = card.getByRole('textbox', { name: 'Problem', exact: true });
  const findProblem = panel.getByRole('button', { name: 'Find Problem card' });
  await expect(card).toBeInViewport({ ratio: 0.5 });
  await card.getByRole('heading', { name: 'Problem', exact: true }).click();
  await boardQuestion.fill('How can we improve onboarding?');
  await expect(sidebarQuestion).toHaveValue('How can we improve onboarding?');
  await expect(panel.getByRole('heading', { name: 'Overview', level: 2 })).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Problem', level: 3 })).toBeVisible();

  const canvas = (await page.getByRole('application', { name: 'Board canvas' }).boundingBox())!;
  await page.mouse.move(canvas.x + canvas.width * 0.85, canvas.y + canvas.height * 0.5);
  await page.mouse.wheel(0, 2400);
  await expect(card).not.toBeInViewport();
  await expect(sidebarQuestion).toBeVisible();
  await expect(sidebarQuestion).toHaveValue('How can we improve onboarding?');
  await sidebarQuestion.fill('Where do new users get stuck?');

  await findProblem.click();
  await expect(card).toBeInViewport({ ratio: 0.5 });
  await expect(boardQuestion).toHaveValue('Where do new users get stuck?');
  await expect(sidebarQuestion).toBeVisible();
  await expect(sidebarQuestion).toHaveValue('Where do new users get stuck?');
});
