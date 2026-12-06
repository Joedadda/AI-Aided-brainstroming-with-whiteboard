import { expect, test, type Page } from '@playwright/test';

// The one Context box (6 Dec): a kind label above it, a question when it looks like a meeting.

async function openContext(page: Page) {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Context Tester');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();
  await page.getByRole('button', { name: /^Context(?:,|$)/ }).click();
  await expect(page.locator('#board-panel').getByRole('heading', { name: 'Context', exact: true })).toBeVisible();
  return page.getByRole('textbox', { name: 'Add context' });
}

const transcript = 'Asha: We need to decide how new users find the split feature.\nRavi: The onboarding tooltip tested badly.\nAsha: Let us drop it and show an example on the home screen.\nMeera: I will draft the example copy by Friday.';

test('a pasted transcript is guessed as a meeting, asked about, and built', async ({ page }) => {
  const box = await openContext(page);
  await box.fill(transcript);
  const label = page.getByRole('button', { name: /^Kind: Meeting/ });
  await expect(label).toBeVisible();
  const question = page.getByRole('group', { name: 'Is this from a meeting?' });
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Yes, a meeting' }).click();
  await expect(question).toBeHidden();
  await expect(page.getByRole('button', { name: /^Kind: Meeting\. You chose/ })).toBeVisible();
  await page.getByRole('button', { name: 'Add and build notes' }).click();
  await expect(page.getByRole('button', { name: 'Review', exact: true })).toBeVisible();
  await expect(box).toHaveValue('');
});

test('sending a guessed meeting asks first, and No adds it as text', async ({ page }) => {
  const box = await openContext(page);
  await box.fill(transcript);
  const question = page.getByRole('group', { name: 'Is this from a meeting?' });
  await expect(question).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'No', exact: true }).click();
  await expect(box).toHaveValue('');
  await expect(page.getByRole('img', { name: 'Pasted text, added by you' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review', exact: true })).toHaveCount(0);
});

test('the kind label follows a link and can be changed by hand', async ({ page }) => {
  const box = await openContext(page);
  await box.fill('People skip the tooltip.');
  await expect(page.getByRole('button', { name: /^Kind: Text/ })).toBeVisible();
  await box.fill('https://example.com/');
  const label = page.getByRole('button', { name: /^Kind: Link/ });
  await expect(label).toBeVisible();
  await box.fill('Notes from the pricing chat.');
  await page.getByRole('button', { name: /^Kind: Text/ }).click();
  await page.getByRole('menuitem', { name: 'Meeting' }).click();
  await expect(page.getByRole('button', { name: /^Kind: Meeting\. You chose/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Is this from a meeting?' })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Meeting name (optional)' })).toBeVisible();
});

test('a link that cannot be read offers to paste the text instead', async ({ page }) => {
  const box = await openContext(page);
  await box.fill('http://192.168.1.1/admin');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'That address is private' })).toBeVisible();
  await page.getByRole('button', { name: 'Paste the text instead' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'That address is private' })).toHaveCount(0);
  await expect(box).toBeFocused();
});
