import { expect, test } from '@playwright/test';

test('a section title opens on one click with a small hit area and preserves header spacing', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Section Editor');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'More demo boards' }).click();
  await page.getByRole('button', { name: 'Start a sample case' }).click();
  await page.getByRole('button', { name: 'Fit to content' }).click();

  const section = page.locator('.react-flow__node-section[data-id="s-frame"]');
  const title = section.getByRole('button', { name: /^Frame: three options/ });
  const editor = section.getByRole('textbox', { name: 'Section name' });
  await title.hover();
  await title.click();
  await expect(editor).toBeFocused();
  await editor.press('Enter');

  // Convert the title's canvas units to viewport pixels so the probe works at the fitted zoom.
  const box = (await title.boundingBox())!;
  const zoom = box.height / 32;
  const titleMiddle = box.y + box.height / 2;
  await page.mouse.click(box.x + box.width + 7 * zoom, titleMiddle);
  await expect(editor).toHaveCount(0);
  await title.hover();
  await page.mouse.click(box.x + box.width + 2 * zoom, titleMiddle);
  await expect(editor).toBeFocused();
  await editor.fill('Frame: onboarding options');
  await editor.press('Enter');

  const renamedTitle = section.getByRole('button', { name: /^Frame: onboarding options/ });
  await renamedTitle.press('F2');
  await expect(editor).toHaveValue('Frame: onboarding options');
  await editor.press('Enter');
  await renamedTitle.hover();
  const padding = await renamedTitle.evaluate((button) => {
    const pill = button.getBoundingClientRect();
    const label = button.querySelector('span')!.getBoundingClientRect();
    const shell = button.closest('.card-shell')!.getBoundingClientRect();
    const header = button.closest('.section-handle')!;
    const icon = header.querySelector('svg')!.getBoundingClientRect();
    const action = [...header.querySelectorAll('button')].at(-1)!.getBoundingClientRect();
    return {
      pillLeft: (label.left - pill.left) / (pill.height / 32),
      pillSideDifference: (label.left - pill.left) - (pill.right - label.right),
      pillVerticalDifference: (label.top - pill.top) - (pill.bottom - label.bottom),
      headerSideDifference: (icon.left - shell.left) - (shell.right - action.right),
      headerTopDifference: pill.top - action.top,
      headerCornerDifference: (pill.top - shell.top) - (icon.left - shell.left),
    };
  });
  expect(padding.pillLeft).toBeGreaterThanOrEqual(10);
  expect(Math.abs(padding.pillSideDifference)).toBeLessThan(1);
  expect(Math.abs(padding.pillVerticalDifference)).toBeLessThan(1);
  expect(Math.abs(padding.headerSideDifference)).toBeLessThan(1);
  expect(Math.abs(padding.headerTopDifference)).toBeLessThan(1);
  expect(Math.abs(padding.headerCornerDifference)).toBeLessThan(1);

  const titleBeforeDrag = (await renamedTitle.boundingBox())!;
  const dragX = titleBeforeDrag.x + titleBeforeDrag.width / 2;
  const dragY = titleBeforeDrag.y + titleBeforeDrag.height / 2;
  await page.mouse.move(dragX, dragY);
  await page.mouse.down();
  await page.mouse.move(dragX - 36, dragY, { steps: 6 });
  await expect.poll(async () => (await renamedTitle.boundingBox())!.x).toBeLessThan(titleBeforeDrag.x - 20);
  await page.mouse.up();
  await expect(editor).toHaveCount(0);
});
