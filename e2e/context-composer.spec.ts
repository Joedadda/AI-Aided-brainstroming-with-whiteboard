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

test('Context shows no tip under the box', async ({ page }) => {
  await openContext(page);
  await expect(page.locator('#board-panel').getByRole('note', { name: 'Context tip' })).toHaveCount(0);
});

test('adding a guessed meeting asks first, and Yes drafts the meeting', async ({ page }) => {
  const box = await openContext(page);
  await box.fill(transcript);
  const label = page.getByRole('button', { name: /^Kind: Meeting/ });
  await expect(label).toBeVisible();
  const question = page.getByRole('group', { name: 'Do you want to build a board?' });
  await expect(question).toHaveCount(0);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(question).toBeHidden();
  await expect(page.getByRole('button', { name: 'Review', exact: true })).toBeVisible();
  await expect(box).toHaveValue('');
});

test('sending a guessed meeting asks first, and No adds it as text', async ({ page }) => {
  const box = await openContext(page);
  await box.fill(transcript);
  const question = page.getByRole('group', { name: 'Do you want to build a board?' });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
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

test('clicking away closes the meeting question and keeps the text', async ({ page }) => {
  const box = await openContext(page);
  await box.fill(transcript);
  const question = page.getByRole('group', { name: 'Do you want to build a board?' });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(question).toBeVisible();
  await question.getByText('It sounds like this content is from a meeting.').click();
  await expect(question).toBeVisible();
  await page.mouse.click(700, 400);
  await expect(question).toBeHidden();
  await expect(box).toHaveValue(transcript);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(question).toBeVisible();
  await box.click();
  await expect(question).toBeHidden();
});

test('an added context item can be renamed, and Escape keeps the old name', async ({ page }) => {
  const box = await openContext(page);
  await box.fill('People skip the tooltip.');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const panel = page.locator('#board-panel');
  const rename = panel.getByRole('button', { name: /^Rename / });
  const field = panel.getByRole('textbox', { name: 'Name', exact: true });
  await rename.click();
  await expect(field).toBeFocused();
  await page.keyboard.type('Tooltip finding');
  await page.keyboard.press('Enter');
  const renamed = panel.getByRole('button', { name: 'Rename Tooltip finding' });
  await expect(renamed).toBeFocused();

  await renamed.click();
  await page.keyboard.type('Thrown away');
  await page.keyboard.press('Escape');
  await expect(renamed).toBeFocused();

  await renamed.click();
  await page.keyboard.type('   ');
  await box.click();
  await expect(renamed).toBeVisible();
  await expect(box).toBeFocused();

  await renamed.click();
  await page.keyboard.type('Saved by clicking away');
  await box.click();
  await expect(panel.getByRole('button', { name: 'Rename Saved by clicking away' })).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: /^Context(?:,|$)/ }).click();
  const list = page.getByRole('button', { name: /^Added context/ });
  if ((await list.getAttribute('aria-expanded')) !== 'true') await list.click();
  await expect(page.getByRole('button', { name: 'Rename Saved by clicking away' })).toBeVisible();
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
  await expect(page.getByRole('group', { name: 'Do you want to build a board?' })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Meeting name (optional)' })).toHaveCount(0);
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

test('queued attachment tags fill the row next to the plus button before wrapping', async ({ page }) => {
  await openContext(page);
  const panel = page.locator('#board-panel');
  const resize = panel.getByRole('separator', { name: 'Resize the sidebar' });
  await resize.press('Shift+ArrowRight');
  const attach = panel.getByRole('button', { name: 'Attach a file' });
  const chooser = page.waitForEvent('filechooser');
  await attach.click();
  const filenames = ['a.md', 'b.md', 'Very-long-attachment-filename-'.repeat(4) + 'notes.md'];
  await (await chooser).setFiles(filenames.map((name) => ({
    name,
    mimeType: 'text/markdown',
    buffer: Buffer.from('Some background notes.'),
  })));

  const tags = panel.getByRole('list', { name: 'Attachments to send' }).getByRole('listitem');
  await expect(tags).toHaveCount(3);
  const send = panel.getByRole('button', { name: 'Send', exact: true });
  const plusBox = (await attach.boundingBox())!;
  const sendBox = (await send.boundingBox())!;
  const first = (await tags.nth(0).boundingBox())!;
  const second = (await tags.nth(1).boundingBox())!;
  const third = (await tags.nth(2).boundingBox())!;
  expect(first.x).toBeGreaterThanOrEqual(plusBox.x + plusBox.width);
  expect(first.y + first.height / 2).toBeGreaterThan(plusBox.y);
  expect(first.y + first.height / 2).toBeLessThan(plusBox.y + plusBox.height);
  expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);
  expect(third.y).toBeGreaterThan(first.y + first.height);
  expect(third.x + third.width).toBeLessThanOrEqual(sendBox.x);

  await resize.press('Shift+ArrowLeft');
  await resize.press('Shift+ArrowLeft');
  await expect(resize).toHaveAttribute('aria-valuenow', '260');
  const narrowFirst = (await tags.nth(0).boundingBox())!;
  const narrowSecond = (await tags.nth(1).boundingBox())!;
  expect(narrowSecond.y).toBeGreaterThan(narrowFirst.y + narrowFirst.height);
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
  await expect(panel.getByRole('button', { name: 'Draft board', exact: true })).toBeEnabled();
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
  const question = page.getByRole('group', { name: 'Do you want to build a board?' });
  await expect(question.getByText('Planning call.txt')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Added context/ })).toHaveCount(0);
  await question.getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Review', exact: true })).toBeVisible();
  await expect(chip).toBeHidden();
});

test('Draft board takes a pasted meeting straight to review', async ({ page }) => {
  const box = await openContext(page);
  const panel = page.locator('#board-panel');
  await box.fill(transcript);
  await expect(panel.getByRole('button', { name: /^Kind: Meeting/ })).toBeVisible();
  await expect(panel.getByRole('group', { name: 'Do you want to build a board?' })).toHaveCount(0);
  const draftBoard = panel.getByRole('button', { name: 'Draft board', exact: true });
  await draftBoard.click();
  const draft = page.getByRole('dialog', { name: 'Board draft' });
  await expect(draft).toBeVisible({ timeout: 25000 });
  await draft.getByRole('button', { name: 'Show notes in Research findings' }).click();
  await expect(draft.getByText('The onboarding tooltip tested badly.', { exact: false })).toBeVisible();
  await draft.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(draft).toBeHidden();
  await expect(panel.getByRole('button', { name: /^Review draft/ })).toBeVisible();
});

test('Draft board includes an attached transcript and text in the same review', async ({ page }) => {
  const box = await openContext(page);
  const panel = page.locator('#board-panel');
  const background = 'New users opened the help centre three times on average.';
  await box.fill(background);
  await panel.getByLabel('Context attachments').setInputFiles({
    name: 'Planning call.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(transcript),
  });
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(panel.getByRole('group', { name: 'Do you want to build a board?' })).toBeVisible();
  await panel.getByRole('button', { name: 'Draft board', exact: true }).click();
  const draft = page.getByRole('dialog', { name: 'Board draft' });
  await expect(draft).toBeVisible({ timeout: 25000 });
  await draft.getByRole('button', { name: 'Show notes in Research findings' }).click();
  await expect(draft.getByText(background, { exact: true })).toBeVisible();
  await expect(draft.getByText('The onboarding tooltip tested badly.', { exact: false })).toBeVisible();
});
