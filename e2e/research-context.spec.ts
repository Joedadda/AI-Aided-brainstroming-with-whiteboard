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
  await pdfCard.getByRole('button', {name:/^Review draft/}).click({timeout:25000});
  expect(submitted).toHaveLength(1);
  const draft=page.getByRole('dialog',{name:'Board draft'});
  await expect(draft).toBeVisible({timeout:25000});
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

test('the Agent focuses Context and Draft board uses only the current input', async ({ page }, info) => {
  const panel = await blankBoard(page);
  const ask = async () => {
    await page.getByRole('button', { name: 'Agent', exact: true }).click();
    await page.getByRole('textbox', { name: 'Message the Agent' }).fill('Can you build a board from my research?');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
  };
  await ask();
  const input = panel.getByRole('textbox', { name: 'Add context' });
  const draftBoard = panel.getByRole('button', { name: 'Draft board', exact: true });
  await expect(input).toBeFocused();
  await expect(draftBoard).toBeDisabled();
  await input.fill('The saved roadmap covers reliability work and a new team permissions model.');
  await panel.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Build Board', exact: true })).toBeVisible();
  await ask();
  await expect(input).toBeFocused();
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
  await review.click({ timeout: 25000 });
  const draft = page.getByRole('dialog', { name: 'Board draft' });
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
  await panel.locator('input[type=file]').setInputFiles({ name: 'Long pricing research.pdf', mimeType: 'application/pdf', buffer: pdf });
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  const pdfCard = panel.getByRole('listitem').filter({ hasText: 'Long pricing research.pdf' });
  await pdfCard.getByRole('button', { name: 'Build Board', exact: true }).click();
  await pdfCard.getByRole('button', { name: /^Review draft/ }).click({ timeout: 25000 });
  const draft = page.getByRole('dialog', { name: 'Board draft' });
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
  await panel.getByRole('button', { name: /^Review draft/ }).click({ timeout: 25000 });
  const draft = page.getByRole('dialog', { name: 'Board draft' });
  await expect(draft.getByText(/Used the first 6,?000 of 9,?800 characters from “Pricing help”/)).toBeVisible();
  await draft.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(draft).toBeHidden();
  await expect(panel.getByRole('button', { name: /^Review draft/ })).toHaveCount(0);
});
