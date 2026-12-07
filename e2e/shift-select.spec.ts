import { expect, test } from '@playwright/test';

// Shift+click adds to the selection even when the first note was picked with a plain click,
// which opens it for typing and puts focus in its text box (user report, 7 Dec).
test('shift+click adds a note after a plain click opened the first one for typing', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Shift tester');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'More demo boards' }).click();
  await page.getByRole('button', { name: 'Start a sample case' }).click();
  await expect(page).toHaveURL(/\/b\/[\w-]+$/);
  await page.getByRole('button', { name: 'Fit to content' }).click();

  const notes = page.locator('.react-flow__node-sticky');
  const first = notes.getByText('Option A. Cut onboarding from six steps to three.', { exact: true });
  const second = notes.getByText('Option B. Add reminders and streaks to bring people back.', { exact: true });

  await first.click();
  await expect(page.getByRole('textbox', { name: 'Sticky note text' })).toBeFocused();
  await second.click({ modifiers: ['Shift'] });
  await expect(page.locator('.react-flow__node-sticky.selected')).toHaveCount(2);

  // A third note keeps adding, and a plain click on a note outside the group still replaces it.
  const others = notes.filter({ hasNotText: /^Option [AB]\./ });
  await others.nth(0).click({ modifiers: ['Shift'] });
  await expect(page.locator('.react-flow__node-sticky.selected')).toHaveCount(3);
  await others.nth(1).click();
  await expect(page.locator('.react-flow__node-sticky.selected')).toHaveCount(1);
});
