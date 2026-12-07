import { expect, test, type Page } from '@playwright/test';

// Fix list - Usability tests 1 and 2. Offline mock AI, real pointer events.

async function join(page: Page, url: string, name: string) {
  await page.goto(url);
  const created = page.waitForResponse((response) => response.url().endsWith('/api/profile') && response.request().method() === 'POST');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill(name);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  return (await (await created).json()).token as string;
}

async function sample(page: Page) {
  const token = await join(page, '/', 'Fix tester');
  await page.getByRole('button', { name: 'More demo boards' }).click();
  await page.getByRole('button', { name: 'Start a sample case' }).click();
  await expect(page).toHaveURL(/\/b\/[\w-]+$/);
  const boardUrl = page.url();
  return { boardUrl, boardId: boardUrl.split('/').at(-1)!, headers: { Authorization: 'Bearer ' + token } };
}

async function select(page: Page, texts: string[]) {
  await expect(async () => {
    await page.getByRole('button', { name: 'Fit to content' }).click();
    await expect(page.locator('.react-flow__node-sticky').getByText(texts.at(-1)!, {exact:true})).toBeInViewport({timeout:1500});
  }).toPass({timeout:10000});
  for (const [index, text] of texts.entries()) {
    await page.locator('.react-flow__node-sticky').getByText(text, { exact: true }).click({ modifiers: index ? ['Shift'] : [] });
    const editor = page.getByRole('textbox', { name: 'Sticky note text' });
    if (await editor.isVisible()) await editor.press('Escape');
  }
  await expect(page.locator('.react-flow__node-sticky.selected')).toHaveCount(texts.length);
}

const cards = ['Option A. Cut onboarding from six steps to three.', 'Option B. Add reminders and streaks to bring people back.'];
const composer = (page: Page) => page.getByRole('textbox', { name: 'Message the Agent' });
const replies = (page: Page) => page.getByRole('log').getByRole('article', { name: 'Agent' });

async function ask(page: Page, text: string) {
  const before = await replies(page).count();
  await composer(page).fill(text);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(replies(page)).toHaveCount(before + 1);
  return replies(page).last();
}

test('1.1 and 2.3: context added after a session starts reaches the chat, and replies say what they used', async ({ page }) => {
  await sample(page);
  await select(page, cards);
  await page.getByRole('button', { name: 'Explore privately', exact: true }).click();
  await expect(composer(page)).toBeVisible();
  const first = await ask(page, 'What context do you have?');
  const scope = first.getByTestId('reply-scope');
  await expect(scope).toHaveText(/^Using 2 cards from this session( and \d+ context items?)?\. Other cards on the board are not included\.$/);
  const before = Number((await scope.textContent())!.match(/and (\d+) context/)?.[1] ?? 0);

  // Add text context on the board while the session is open.
  await page.getByRole('button', { name: 'Close session' }).click();
  await page.getByRole('button', { name: /^Context(?:,|$)/ }).click();
  await page.getByRole('textbox', { name: 'Add context' }).fill('Churn interviews say the invite step feels pushy.');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Churn interviews say the invite step feels pushy').first()).toBeVisible();
  await page.getByRole('button', { name: /^Problem/ }).first().click();
  await page.getByRole('region', { name: 'Your sessions' }).getByRole('button').first().click();

  const second = await ask(page, 'What context do you have now?');
  await expect(second).toContainText('Churn interviews say the invite step feels pushy');
  await expect(second.getByTestId('reply-scope')).toHaveText(new RegExp(`and ${before + 1} context items?\.`));
  // An unchanged scope is not repeated.
  const third = await ask(page, 'What context do you have?');
  await expect(third.getByTestId('reply-scope')).toHaveCount(0);
});

test('1.2: coming back from a report or a session keeps the viewport and selection', async ({ page }) => {
  await join(page, '/', 'View keeper');
  await page.getByRole('button', { name: 'See a finished example' }).click();
  await expect(page).toHaveURL(/\/b\/[\w-]+$/);
  const boardUrl = page.url();
  await page.getByRole('button', { name: 'Fit to content' }).click();
  const note = page.locator('.react-flow__node-sticky').first();
  await note.click();
  const editor = page.getByRole('textbox', { name: 'Sticky note text' });
  if (await editor.isVisible()) await editor.press('Escape');
  await expect(page.locator('.react-flow__node-sticky.selected')).toHaveCount(1);
  // Pan and zoom by hand.
  const box = (await page.locator('.react-flow__pane').boundingBox())!;
  await page.mouse.move(box.x + box.width - 60, box.y + box.height - 60);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(500);
  const viewport = () => page.locator('.react-flow__viewport').evaluate((el) => getComputedStyle(el).transform);
  const before = await viewport();

  // Open a report from the sidebar, then Back.
  await page.getByRole('navigation', { name: 'Sidebar panels' }).getByRole('button', { name: 'Reports and decisions', exact: true }).click();
  await page.getByRole('region', { name: 'Reports and decisions' }).getByRole('button', { name: /^Open report / }).first().click();
  await expect(page).toHaveURL(/\/report\//);
  await page.goBack();
  await expect(page).toHaveURL(boardUrl);
  await expect(page.locator('.react-flow__node-sticky.selected')).toHaveCount(1);
  await expect.poll(viewport).toBe(before);
  await expect(page.getByRole('region', { name: 'Reports and decisions' })).toBeVisible();

  // A reload in the same tab keeps the viewport too.
  await page.reload();
  await expect.poll(viewport).toBe(before);
});

test('1.3: one click on a report card selects it; Open report opens it', async ({ page }) => {
  await join(page, '/', 'Report reader');
  await page.getByRole('button', { name: 'See a finished example' }).click();
  await expect(page).toHaveURL(/\/b\/[\w-]+$/);
  const boardUrl = page.url();
  await page.getByRole('button', { name: 'Fit to content' }).click();
  const card = page.getByTestId('report-card').first();
  // The centre is the summary text, clear of the tick box and Open report at any zoom.
  await card.click();
  await expect(page).toHaveURL(boardUrl);
  await expect(card).toHaveAttribute('data-selected', 'true');
  await card.getByRole('button', { name: /^Open report / }).click();
  await expect(page).toHaveURL(/\/report\//);
});
