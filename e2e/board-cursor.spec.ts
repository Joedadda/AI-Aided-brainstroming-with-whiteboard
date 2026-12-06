import { expect, test } from '@playwright/test';

test('the board uses the arrow over notes and a hand during pan drags', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Cursor Tester');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'More demo boards' }).click();
  await page.getByRole('button', { name: 'Start a sample case' }).click();
  await page.getByRole('button', { name: 'Fit to content' }).click();

  const pane = page.locator('.react-flow__pane');
  const note = page.getByText('Option A. Cut onboarding from six steps to three.', { exact: true });
  const paneCursor = () => pane.evaluate((element) => getComputedStyle(element, '::before').cursor);

  await note.hover();
  const arrow = await paneCursor();
  expect(arrow).toMatch(/^url\(".*"\) 3 3, default$/);
  await expect(note).toHaveCSS('cursor', arrow);
  const sectionHeader = page.locator('.section-handle').first();
  await expect(sectionHeader).toHaveCSS('cursor', arrow);
  await expect(sectionHeader.getByRole('button', { name: /press Enter to rename/i })).toHaveCSS('cursor', arrow);

  const noteBox = (await note.boundingBox())!;
  const noteX = noteBox.x + noteBox.width / 2;
  const noteY = noteBox.y + noteBox.height / 2;
  await page.mouse.down();
  await page.mouse.move(noteX, noteY + 12, { steps: 4 });
  await expect(note).toHaveCSS('cursor', arrow);
  await page.mouse.up();

  const canvas = (await pane.boundingBox())!;
  const x = canvas.x + canvas.width * 0.8;
  const y = canvas.y + canvas.height * 0.2;
  for (const button of ['middle', 'right', 'left'] as const) {
    const start = button === 'middle' ? (await note.boundingBox())! : null;
    const startX = start ? start.x + start.width / 2 : x;
    const startY = start ? start.y + start.height / 2 : y;
    await page.mouse.move(startX, startY);
    if (button === 'left') await page.keyboard.down('Space');
    await expect.poll(paneCursor).toBe(arrow);
    await page.mouse.down({ button });
    await page.mouse.move(startX - 32, startY + 20, { steps: 4 });
    await expect.poll(paneCursor).toBe('grabbing');
    await expect(note).toHaveCSS('cursor', 'grabbing');
    await page.mouse.up({ button });
    if (button === 'left') await page.keyboard.up('Space');
    await expect.poll(paneCursor).toBe(arrow);
    await expect(note).toHaveCSS('cursor', arrow);
  }

  await page.keyboard.press('h');
  await expect.poll(paneCursor).toBe(arrow);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 32, y + 20, { steps: 4 });
  await expect.poll(paneCursor).toBe('grabbing');
  await page.mouse.up();
  await expect.poll(paneCursor).toBe(arrow);

  await page.keyboard.press('s');
  await expect.poll(paneCursor).toBe('crosshair');
});
