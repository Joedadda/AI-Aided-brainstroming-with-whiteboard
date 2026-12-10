import { expect, test, type Page } from '@playwright/test';

test('a saved PDF card drafts only that PDF and a screenshot stays available in Context', async ({page,context}, info) => {
  const source = await context.newPage();
  await source.setContent('<main style="font:24px Arial;padding:40px"><h1>Invite teammates</h1><label>Work email <input value="team@example.test"></label><button>Send invite</button><p>People can skip invitations during setup.</p></main>');
  const screenshot = await source.locator('main').screenshot({path:info.outputPath('invite-flow.png')});
  const pdf = await source.pdf();
  await source.close();
  await page.goto('/');
  await page.getByRole('textbox',{name:'Your name on the board'}).fill('Research tester');
  await page.getByRole('button',{name:'Start',exact:true}).click();
  await page.getByRole('button',{name:'Start a new board'}).click();
  await page.getByRole('button',{name:/^Context(?:,|$)/}).click();
  const panel = page.locator('#board-panel');
  const picker = panel.getByLabel('Context attachments');
  await picker.setInputFiles({name:'unsupported.zip',mimeType:'application/zip',buffer:Buffer.from('unsupported')});
  await expect(page.getByRole('alert')).toContainText('Choose PDF');
  const uploads: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && /\/(pdf|images|ai\/context)$/.test(request.url())) uploads.push(request.url());
  });
  await picker.setInputFiles({name:'Invitation research.pdf',mimeType:'application/pdf',buffer:pdf});
  await picker.setInputFiles({name:'invite.png',mimeType:'image/png',buffer:screenshot});
  const queue = panel.getByRole('list', { name: 'Attachments to send' });
  await expect(queue.getByText('Invitation research.pdf', { exact: true })).toBeVisible();
  await expect(queue.getByText('invite.png', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: /^Added context/ })).toHaveCount(0);
  expect(uploads).toEqual([]);
  const uploaded = page.waitForResponse(r=>r.url().endsWith('/images') && r.request().method()==='POST');
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  expect((await uploaded).status()).toBe(200);
  await expect(queue).toHaveCount(0);
  await expect(panel.getByRole('button', {name:'Draft board',exact:true})).toBeDisabled();
  const pdfCard = panel.getByRole('listitem').filter({hasText:'Invitation research.pdf'});
  await expect(pdfCard.getByRole('button', {name:'View more'})).toBeVisible();
  await expect(panel.getByRole('listitem').filter({hasText:'Screenshot'}).getByRole('button', {name:'Build Board'})).toBeVisible();
  await page.screenshot({path:info.outputPath('context-card-actions.png'),animations:'disabled'});
  const submitted: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/research-source')) submitted.push(request.url());
  });
  await page.route('**/api/meetings/*/session', (route) => route.abort('failed'), { times: 1 });
  const research = page.waitForResponse((r) => r.url().endsWith('/research-source') && r.ok());
  await pdfCard.getByRole('button', {name:'Build Board',exact:true}).click();
  expect(await (await research).json()).toMatchObject({ title: 'Invitation research.pdf' });
  await expect(pdfCard.getByRole('alert')).toContainText('Could not connect');
  await pdfCard.getByRole('button', {name:'Retry',exact:true}).click();
  // The review opens by itself when the draft is ready.
  const draft=page.getByRole('dialog',{name:'Board draft'});
  await expect(draft).toBeVisible({timeout:25000});
  expect(submitted).toHaveLength(1);
  await expect(page.locator('.react-flow__node-sticky')).toHaveCount(0);
  await draft.getByRole('button',{name:/Add to board/i}).click();
  await expect(page.locator('.react-flow__node-sticky').first()).toBeVisible();
  const chat=page.getByRole('button',{name:/^Agent(?:,|$)/}).first();
  await chat.click();
  const composer=page.getByRole('textbox',{name:'Message the Agent'});
  await composer.fill('What is visible in the screenshot?');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  await expect(page.getByRole('log')).toContainText('Attached 1 screenshot to this turn.');
  await page.getByRole('button',{name:/^Context(?:,|$)/}).click();
  if (!(await page.getByRole('button',{name:'Remove Screenshot',exact:true}).isVisible())) await page.getByRole('button',{name:/Added context/}).click();
  const removed=page.waitForResponse(r=>r.url().includes('/api/images/') && r.request().method()==='DELETE');
  await page.getByRole('button',{name:'Remove Screenshot',exact:true}).click();
  expect((await removed).ok()).toBeTruthy();
});

async function blankBoard(page: Page) {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Draft reviewer');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();
  return page.locator('#board-panel');
}

test('the Agent drafts from a long paste using the separate chat request', async ({ page }) => {
  await blankBoard(page);
  await page.getByRole('button', { name: 'Agent', exact: true }).click();
  const input = page.getByRole('textbox', { name: 'Message the Agent' });
  const send = page.getByRole('button', { name: 'Send', exact: true });
  const lastLine = 'Sanket owns the prototype walkthrough.';
  const brief = [
    'Place every task in one section.',
    'The team needs to compare the onboarding options before the review. '.repeat(25),
    lastLine,
  ].join('\n');
  await input.focus();
  await input.evaluate((element, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, brief);
  await expect(input).toHaveValue('');
  const queue = page.getByRole('list', { name: 'Context to add when you send' });
  await expect(queue.getByText('Pasted text', { exact: true })).toBeVisible();
  const contextSaved = page.waitForResponse((r) => /\/api\/explorations\/[^/]+\/context$/.test(r.url()) && r.ok());
  await send.click();
  const saved = await contextSaved;
  const { chip } = await saved.json();
  expect(chip.source).toBe(brief);
  await expect(queue).toHaveCount(0);

  const request = "You to build me a board from this content. I'm not Sanket so things that are specifically asked of Sanket, create a new bucket for it. I need this board so I can visualise problem-solving this.";
  await input.fill(request);
  const sourceRequests: unknown[] = [];
  await page.route('**/api/boards/*/research-source', (route) => {
    sourceRequests.push(route.request().postDataJSON());
    return route.abort('failed');
  }, { times: 1 });
  await send.click();
  await expect(page.getByRole('alert')).toContainText('Could not connect');
  const sourceSaved = page.waitForResponse((r) => r.url().endsWith('/research-source') && r.ok());
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  const source = await sourceSaved;
  const expected = { explorationId: saved.url().split('/').at(-2), chipIds: [chip.id], userRequest: request };
  expect(sourceRequests).toEqual([expected]);
  expect(source.request().postDataJSON()).toEqual(expected);

  await page.getByRole('button', { name: 'Review draft', exact: true }).click();
  const draft = page.getByRole('dialog', { name: 'Board draft' });
  await draft.getByRole('button', { name: 'Show notes in Research findings' }).click();
  await expect(draft.getByText(lastLine, { exact: true })).toBeVisible();
  await expect(page.locator('.react-flow__node-sticky')).toHaveCount(0);
});

for (const view of ['sidebar', 'full screen'] as const) {
  test(`the Agent drafts a board from dropped private context in the ${view}`, async ({ page }, info) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await blankBoard(page);
    await page.getByRole('button', { name: 'Agent', exact: true }).click();
    if (view === 'full screen') {
      await page.getByRole('button', { name: 'Open private session' }).click();
      await expect(page).toHaveURL(/\/canvas\/[\w-]+$/);
    }
    const url = page.url();
    const input = page.getByRole('textbox', { name: 'Message the Agent' });
    const send = page.getByRole('button', { name: 'Send', exact: true });
    const attachments = page.getByRole('list', { name: 'Context to add when you send' });
    const findings = 'Five participants missed the pricing comparison table on mobile.';
    const drop = async (name: string, text: string) => {
      await expect(input).toBeEnabled();
      const transfer = await page.evaluateHandle(({ name, text }) => {
        const data = new DataTransfer();
        data.items.add(new File([text], name, { type: 'text/plain' }));
        return data;
      }, { name, text });
      try {
        await input.dispatchEvent('drop', { dataTransfer: transfer });
        await expect(attachments.getByText(name, { exact: true })).toBeVisible();
      } finally {
        await transfer.dispose();
      }
    };

    if (view === 'sidebar') {
      await input.fill('Build a board from this');
      await send.click();
      await expect(page.getByRole('alert')).toContainText('Attach a file');
      await expect(page).toHaveURL(url);
      await input.clear();
      await drop('Old roadmap.txt', 'The old roadmap describes reliability work.');
      await send.click();
      await expect(attachments).toHaveCount(0);
    }

    const saved = page.waitForResponse((r) => /\/api\/explorations\/[^/]+\/context$/.test(r.url()) && r.ok());
    await drop('Pricing interviews.txt', findings);
    if (view === 'full screen') {
      await send.click();
      await expect(attachments).toHaveCount(0);
    }
    await input.fill('Build a board from this');
    if (view === 'sidebar') await page.route('**/api/meetings/*/session', (route) => route.abort('failed'), { times: 1 });
    const research = page.waitForResponse((r) => r.url().endsWith('/research-source') && r.ok());
    await send.click();
    const response = await research;
    const uploaded = await saved;
    const { chip } = await uploaded.json();
    expect(response.request().postDataJSON()).toEqual({
      explorationId: uploaded.url().split('/').at(-2),
      chipIds: [chip.id],
      userRequest: 'Build a board from this',
    });
    expect(await response.json()).toMatchObject({ title: 'Pricing interviews.txt' });
    if (view === 'full screen') {
      const other = await page.request.post('/api/profile', { data: { name: 'Another collaborator' } });
      const { token } = await other.json();
      const denied = await page.request.post(response.url(), {
        headers: { Authorization: `Bearer ${token}` },
        data: response.request().postDataJSON(),
      });
      expect(denied.status()).toBe(404);
    }
    await expect(page).toHaveURL(url);
    await expect(input).toBeVisible();
    if (view === 'sidebar') {
      await expect(page.getByRole('alert')).toContainText('Could not connect');
      await page.getByRole('button', { name: 'Retry', exact: true }).click();
    }
    const review = page.getByRole('button', { name: 'Review draft', exact: true });
    await expect(review).toBeVisible({ timeout: 25000 });
    await expect(page.locator('.react-flow__node-sticky')).toHaveCount(0);
    await review.click();
    const draft = page.getByRole('dialog', { name: 'Board draft' });
    await draft.getByRole('button', { name: 'Show notes in Research findings' }).click();
    await expect(draft.getByRole('button', { name: 'Edit text of Research findings, note 1' })).toHaveText(findings);
    await expect(draft.getByText(/old roadmap/i)).toHaveCount(0);
    await expect(page).toHaveURL(url);
    await page.screenshot({ path: info.outputPath('agent-board-draft.png'), animations: 'disabled' });
    await draft.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(draft).toBeHidden();
    await expect(review).toBeVisible();
    await review.click();
    await draft.getByRole('button', { name: 'Add to board' }).click();
    await expect(page.locator('.react-flow__node-sticky').getByText(findings, { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Context(?:,|$)/ })).toHaveAttribute('aria-label', 'Context');
    expect(pageErrors).toEqual([]);
  });
}

test('Draft board uses only the current Context input', async ({ page }, info) => {
  const panel = await blankBoard(page);
  await page.getByRole('button', { name: 'Context', exact: true }).click();
  const input = panel.getByRole('textbox', { name: 'Add context' });
  const draftBoard = panel.getByRole('button', { name: 'Draft board', exact: true });
  await expect(draftBoard).toBeDisabled();
  await input.fill('The saved roadmap covers reliability work and a new team permissions model.');
  await panel.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Build Board', exact: true })).toBeVisible();
  await expect(draftBoard).toBeDisabled();
  await input.fill('Five of eight participants missed the comparison table on the pricing page. On mobile, people read prices more easily when the price was next to the plan name.');

  let release!: () => void;
  const paused = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/meetings/*/session', async (route) => {
    await paused;
    await route.continue();
  }, { times: 1 });
  try {
    const research = page.waitForResponse((r) => r.url().endsWith('/research-source') && r.ok());
    await draftBoard.click();
    const response = await research;
    expect(response.request().postDataJSON().chipIds).toHaveLength(1);
    expect(await response.json()).toMatchObject({ title: expect.stringMatching(/^Five of eight/) });
    await expect(panel.getByRole('status').filter({ hasText: 'Drafting board…' })).toBeVisible();
    await expect(panel.getByRole('group', { name: 'Choose up to six sources' })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('drafting.png'), animations: 'disabled' });
  } finally {
    release();
  }
  const review = panel.getByRole('button', { name: /^Review draft/ });
  const draft = page.getByRole('dialog', { name: 'Board draft' });
  await expect(draft).toBeVisible({ timeout: 25000 });
  const show = draft.getByRole('button', { name: 'Show notes in Research findings' });
  const edit = draft.getByRole('button', { name: 'Edit text of Research findings, note 1' });
  const include = draft.getByRole('checkbox', { name: 'Include Research findings, note 1' });
  await show.click();
  await expect(edit).toContainText('Five of eight participants');
  await expect(draft.getByText(/saved roadmap/)).toHaveCount(0);
  await edit.click();
  const note = draft.getByRole('textbox', { name: 'text of Research findings, note 1' });
  await note.fill('Move the comparison table above the fold.');
  await note.press('Enter');
  await expect(draft.getByRole('button', { name: /^View Five of eight/ })).toBeVisible();
  await include.uncheck();
  await page.route('**/api/meeting-drafts/*/review', (route) => route.abort('failed'), { times: 1 });
  await draft.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(draft.getByRole('alert')).toContainText('Could not save your edits.');
  await expect(edit).toHaveText('Move the comparison table above the fold.');
  await expect(include).not.toBeChecked();
  await draft.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(draft).toBeHidden();
  await review.click();
  await show.click();
  await expect(edit).toHaveText('Move the comparison table above the fold.');
  await expect(include).not.toBeChecked();
  await include.check();
  await draft.getByRole('button', { name: 'Add to board' }).click();
  await expect(page.getByText('Move the comparison table above the fold.', { exact: true })).toBeVisible();
  await page.getByRole('status').filter({ hasText: /Added .*from selected context/ }).getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.react-flow__node-sticky')).toHaveCount(0);
});

test('a saved PDF card identifies the portion of the PDF used', async ({ page, context }, info) => {
  const source = await context.newPage();
  const passages = Array.from({ length: 390 }, (_, i) => `<p>Observation ${i + 1}. Visitors discussed plan pricing, comparisons between the starter and team options, where to find the limits, and what the error message means. They described meeting an unexpected limit when adding another collaborator.</p>`).join('');
  await source.setContent(`<main style="font: 9px Arial; width: 680px">${passages}</main>`);
  const pdf = await source.pdf();
  await source.close();
  const panel = await blankBoard(page);
  await page.getByRole('button', { name: /^Context(?:,|$)/ }).click();
  await panel.getByLabel('Context attachments').setInputFiles({ name: 'Long pricing research.pdf', mimeType: 'application/pdf', buffer: pdf });
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  const pdfCard = panel.getByRole('listitem').filter({ hasText: 'Long pricing research.pdf' });
  await pdfCard.getByRole('button', { name: 'Build Board', exact: true }).click();
  const draft = page.getByRole('dialog', { name: 'Board draft' });
  await expect(draft).toBeVisible({ timeout: 25000 });
  const warning = draft.getByText(/Used the first .* characters from “Long pricing research\.pdf”/);
  await expect(warning).toBeVisible();
  const numbers = (await warning.innerText()).match(/[\d,]+/g)?.map((number) => Number(number.replaceAll(',', ''))) ?? [];
  expect(numbers[0]).toBeLessThan(numbers[1]);
  await page.screenshot({ path: info.outputPath('coverage.png'), animations: 'disabled' });
  await draft.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(draft).toBeHidden();
  await expect(pdfCard.getByRole('button', { name: 'Build Board', exact: true })).toBeVisible();
});

test('drafting a link from the input reports the portion used', async ({ page }) => {
  const panel = await blankBoard(page);
  await page.getByRole('button', { name: /^Context(?:,|$)/ }).click();
  const linkText = 'Check the help center for the limits on extra teammates. '.repeat(160).slice(0, 6000);
  await page.route('**/api/boards/*/ai/context', async (route) => {
    if (route.request().postDataJSON().type !== 'link') return route.continue();
    await route.fulfill({
      json: { status: 'ready', title: 'Pricing help', summary: 'Plans have different teammate limits.', fullText: linkText, sourceTextLength: 9800 },
    });
  });
  await panel.getByRole('textbox', { name: 'Add context' }).fill('https://example.com/help');
  await panel.getByRole('button', { name: 'Draft board', exact: true }).click();
  const draft = page.getByRole('dialog', { name: 'Board draft' });
  await expect(draft).toBeVisible({ timeout: 25000 });
  await expect(draft.getByText(/Used the first 6,?000 of 9,?800 characters from “Pricing help”/)).toBeVisible();
  await draft.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(draft).toBeHidden();
  await expect(panel.getByRole('button', { name: /^Review draft/ })).toHaveCount(0);
});

test('Draft board drafts one board from a queued PDF and image', async ({ page, context }, info) => {
  const source = await context.newPage();
  await source.setContent('<main style="font:24px Arial;padding:40px"><h1>Quarterly report</h1><p>Support tickets rose 30 percent after the billing change. Most were about duplicate charges.</p></main>');
  const screenshot = await source.locator('main').screenshot({ path: info.outputPath('report.png') });
  const pdf = await source.pdf();
  await source.close();
  const panel = await blankBoard(page);
  await page.getByRole('button', { name: 'Context', exact: true }).click();
  const picker = panel.getByLabel('Context attachments');
  await picker.setInputFiles({ name: 'Quarterly report.pdf', mimeType: 'application/pdf', buffer: pdf });
  await picker.setInputFiles({ name: 'report.png', mimeType: 'image/png', buffer: screenshot });
  const draftBoard = panel.getByRole('button', { name: 'Draft board', exact: true });
  await expect(draftBoard).toBeEnabled();
  const research = page.waitForResponse((r) => r.url().endsWith('/research-source') && r.ok());
  await draftBoard.click();
  const response = await research;
  expect(response.request().postDataJSON().chipIds).toHaveLength(2);
  await expect(panel.getByRole('list', { name: 'Attachments to send' })).toHaveCount(0);
  const draft = page.getByRole('dialog', { name: 'Board draft' });
  await expect(draft).toBeVisible({ timeout: 25000 });
  await draft.getByRole('button', { name: 'Add to board' }).click();
  await expect(page.locator('.react-flow__node-sticky').first()).toBeVisible();
});
