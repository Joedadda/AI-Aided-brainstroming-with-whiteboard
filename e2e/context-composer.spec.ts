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

test('a pasted image stays local and a failed upload can be sent again without resending text', async ({ page }) => {
  const box = await openContext(page);
  const panel = page.locator('#board-panel');
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && /\/(images|ai\/context(?:-kind)?)$/.test(request.url())) requests.push(request.url());
  });
  await box.fill('Participants compared the two pricing plans before choosing. '.repeat(5).trim());
  const clipboard = await page.evaluateHandle(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not create a test image.')));
    });
    const transfer = new DataTransfer();
    transfer.items.add(new File([png], 'Pricing screenshot.png', { type: 'image/png' }));
    return transfer;
  });
  const pasteImage = () => box.evaluate((input, clipboardData) => input.dispatchEvent(new ClipboardEvent('paste', {
    bubbles: true, cancelable: true, clipboardData,
  })), clipboard);
  expect(await pasteImage()).toBe(false);
  const remove = panel.getByRole('button', { name: 'Remove Pricing screenshot.png attachment' });
  await expect(remove).toBeVisible();
  await page.getByRole('button', { name: 'Agent', exact: true }).click();
  await page.getByRole('button', { name: /^Context(?:,|$)/ }).click();
  await expect(remove).toBeVisible();
  await remove.click();
  await expect(remove).toBeHidden();
  await expect(box).toBeFocused();
  expect(await pasteImage()).toBe(false);
  await expect(remove).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Draft board', exact: true })).toBeDisabled();
  await expect(panel.getByRole('button', { name: /^Added context/ })).toHaveCount(0);
  expect(requests).toEqual([]);

  await page.route('**/api/boards/*/images', (route) => route.abort('failed'), { times: 1 });
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(panel.getByRole('alert')).toContainText('Pricing screenshot.png');
  await expect(box).toHaveValue('');
  await expect(remove).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Added context (1)' })).toBeVisible();
  await box.press('Control+Enter');
  await expect(panel.getByRole('button', { name: 'Added context (2)' })).toBeVisible();
  await expect(remove).toBeHidden();
  expect(requests.filter((url) => url.endsWith('/ai/context'))).toHaveLength(1);
  expect(requests.filter((url) => url.endsWith('/images'))).toHaveLength(2);
});

test('a dropped transcript stays queued until Send and still asks whether it is a meeting', async ({ page }) => {
  const box = await openContext(page);
  const transfer = await page.evaluateHandle((text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], 'Planning call.txt', { type: 'text/plain' }));
    return data;
  }, transcript);
  await box.dispatchEvent('drop', { dataTransfer: transfer });
  await expect(box).toHaveValue('');
  const chip = page.getByRole('list', { name: 'Attachments to send' });
  await expect(chip.getByText('Planning call.txt')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Added context/ })).toHaveCount(0);
  await page.locator('#board-panel').getByRole('button', { name: 'Send', exact: true }).click();
  const question = page.getByRole('group', { name: 'Is this file from a meeting?' });
  await expect(question.getByText('Planning call.txt')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Added context/ })).toHaveCount(0);
  await question.getByRole('button', { name: 'Yes, a meeting' }).click();
  await expect(page.getByRole('button', { name: 'Review', exact: true })).toBeVisible();
  await expect(chip).toBeHidden();
});
