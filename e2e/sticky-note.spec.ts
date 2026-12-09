import { expect, test } from '@playwright/test';
import type { MeetingDraftView } from '../shared/meeting-schema.ts';

test('blank board adds general context and a meeting from the same field', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Facilitator');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();

  const setup = page.getByRole('region', { name: 'Board setup' });
  const context = setup.getByRole('region', { name: 'Build a board with your context', exact: true });
  await expect(context).toBeInViewport();
  const sources = context.getByRole('list', { name: 'Supported sources' });
  await expect(sources.getByRole('listitem')).toHaveText(['Meeting notes and transcripts', 'Links', 'Files']);
  await expect(sources.locator('svg')).toHaveCount(3);
  const info = context.getByRole('button', { name: 'How building a board works' });
  const help = page.getByRole('dialog', { name: 'How building a board works' });
  await info.hover();
  await expect(help).toContainText('Review and edit the draft before adding it to the board.');
  await context.getByRole('heading').hover();
  await expect(help).toBeHidden();
  await info.press('Enter');
  await expect(help).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await context.getByRole('button', { name: 'Build a board', exact: true }).click();
  const box = page.getByRole('textbox', { name: 'Add context' });
  await expect(box).toBeFocused();
  await box.fill('Research shows people missed the onboarding tooltip.');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Pasted text, added by you' })).toBeVisible();
  await expect(context).toHaveCount(0);
  await box.fill([
    'WEBVTT',
    '00:00.000 --> 00:06.000\n<v Mira>The critique focused on the onboarding screen and the labels used on its first two steps.',
    '00:06.000 --> 00:12.000\n<v Dev>The progress indicator is too subtle and people missed the step count when reviewing the prototype.',
    '00:12.000 --> 00:18.000\n<v Mira>We also noticed the primary action and the skip link are hard to distinguish at a glance.',
    '00:18.000 --> 00:24.000\n<v Dev>The welcome headline is clear. Mira will revise the skip link by Friday.',
  ].join('\n\n'));
  await page.getByRole('button', { name: 'Yes', exact: true }).click();
  await page.getByRole('button', { name: 'Add and build notes' }).click();
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  const proposed = page.getByRole('textbox', { name: 'Problem statement' });
  await expect(proposed).toHaveValue(/\?$/);
  const question = await proposed.inputValue();
  await expect(page.getByRole('button', { name: 'Show notes in Next steps' })).toBeVisible();
  await page.getByRole('button', { name: 'Add to board' }).click();
  await expect(page.locator('#problem-field')).toHaveValue(question);
  await expect(page.getByText('Mira: revise the skip link by Friday.', { exact: true })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('#problem-field')).toBeEmpty();
  await expect(page.locator('.sticky-note')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Board title' })).toBeEmpty();
});

test('an owner can review extra meeting points by keyboard and the draft stays private', async ({ page, browser }) => {
  const topics = ['Test the skip link with new users.', 'Check whether the progress count is visible.'];
  const problem = 'How can we make the skip link easier to find';
  let draftId = '';
  await page.route('**/api/meetings/*/session', async (route) => {
    const response = await route.fetch();
    const stream = (await response.text()).replace(/^event: done\ndata: (.+)$/m, (_, json: string) => {
      const result = JSON.parse(json) as { draftId: string; draft: MeetingDraftView };
      draftId = result.draftId;
      result.draft.problem = `${problem}, and what still needs to be clarified before the next review?`;
      const [source] = result.draft.sections[0].notes[0].passages;
      result.draft.moreTopics = [{ title: 'Testing', notes: topics.map((text) => ({ text, kind: 'idea', sourceIds: [source.id], passages: [source] })) }];
      return `event: done\ndata: ${JSON.stringify(result)}`;
    });
    await route.fulfill({ response, body: stream });
  });
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Meeting Owner');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();
  await page.getByRole('button', { name: 'Build a board', exact: true }).click();
  await page.getByRole('textbox', { name: 'Add context' }).fill([
    'The onboarding team wants to know whether people see the current skip link.',
    'The existing progress counter is visible on the welcome screen only.',
    'The next test will use the existing onboarding screens and new participants.',
  ].map((line) => `- ${line}`).join('\n'));
  await page.getByRole('button', { name: /^Kind: Text/ }).click();
  await page.getByRole('menuitem', { name: 'Meeting' }).click();
  await page.getByRole('button', { name: 'Add and build notes' }).click();
  const review = page.getByRole('button', { name: 'Review', exact: true });
  await review.press('Enter');
  const sheet = page.getByRole('dialog', { name: /^Session from/ });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('textbox', { name: 'Problem statement' })).toHaveValue(`${problem}?`);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(review).toBeFocused();
  await page.keyboard.press('Enter');
  await sheet.getByRole('button', { name: 'Add them', exact: true }).press('Enter');
  const group = sheet.getByRole('region', { name: 'Testing', exact: true });
  await group.getByRole('button', { name: 'Show notes in Testing' }).press('Enter');
  await group.getByRole('button', { name: 'From the meeting' }).first().press('Enter');
  await expect(group.getByRole('listitem').filter({ hasText: /The onboarding team/ }).last()).toBeVisible();
  await expect(group.getByText(/^Part \d+:/)).toHaveCount(0);

  const observer = await browser.newPage();
  try {
    await observer.goto(page.url());
    await observer.getByRole('textbox', { name: 'Your name on the board' }).fill('Meeting Reader');
    await observer.getByRole('button', { name: 'Start', exact: true }).click();
    await observer.getByRole('button', { name: /^Context(?:,|$)/ }).click();
    await observer.getByRole('button', { name: /^Added context/ }).click();
    await observer.getByRole('button', { name: 'View more', exact: true }).click();
    await expect(observer.getByText(/The onboarding team wants to know/)).toBeVisible();
    await expect(observer.getByRole('button', { name: 'Review', exact: true })).toHaveCount(0);
    const status = await observer.evaluate(async (id) => {
      const { state } = JSON.parse(localStorage.getItem('sem-profile-v1')!);
      const response = await fetch(`/api/meeting-drafts/${id}`, { headers: { Authorization: `Bearer ${state.profile.token}` } });
      return response.status;
    }, draftId);
    expect(status).toBe(404);
    await expect(observer.getByText(topics[0], { exact: true })).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Add to board' }).press('Enter');
    await page.getByRole('button', { name: 'Fit to content' }).click();
    await expect(page.getByText(topics[0], { exact: true })).toBeVisible();
    await observer.getByRole('button', { name: 'Fit to content' }).click();
    await expect(observer.getByText(topics[0], { exact: true })).toBeVisible();
  } finally {
    await observer.close();
  }
});

test('the first written note clears the blank-board context prompt', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Note Editor');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();
  const context = page.getByRole('region', { name: 'Build a board with your context', exact: true });
  await expect(context).toBeVisible();
  await page.locator('#board-panel').getByRole('heading', { name: 'Problem', exact: true }).click();
  await page.keyboard.press('s');
  await page.keyboard.press('Enter');
  const editor = page.getByRole('textbox', { name: 'Sticky note text' });
  await editor.fill('Start with the onboarding critique.');
  await editor.press('Escape');
  await expect(page.locator('.sticky-note')).toHaveAttribute('data-color', 'yellow');
  await expect(page.locator('.sticky-note .paper')).toHaveCSS('background-color', 'rgb(255, 229, 176)');
  const paper = await page.locator('.sticky-note').getAttribute('data-color');
  await expect(page.getByRole('button', { name: 'Sticky note (S)', exact: true }).locator('svg path').first())
    .toHaveAttribute('fill', `var(--color-paper-${paper})`);
  await expect(context).toHaveCount(0);
  await expect(page.locator('#problem-field')).toBeVisible();
  await page.reload();
  await expect(page.locator('.sticky-note')).toHaveAttribute('data-color', 'yellow');
  await expect(page.locator('#problem-field')).toBeVisible();
  await expect(context).toHaveCount(0);
});

test('skipping the setup prompt keeps context available in the sidebar', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Board Owner');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();

  const context = page.getByRole('region', { name: 'Build a board with your context', exact: true });
  await context.getByRole('button', { name: 'Skip context' }).click();
  await expect(context).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Board setup' })).toBeVisible();
  await expect(context).toHaveCount(0);
  await page.getByRole('button', { name: /^Context(?:,|$)/ }).click();
  await expect(page.getByRole('textbox', { name: 'Add context' })).toBeVisible();
});

test('the selection toolbar locks and unlocks the same note', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Note Editor');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'More demo boards' }).click();
  await page.getByRole('button', { name: 'Start a sample case' }).click();
  await page.getByRole('button', { name: 'Fit to content' }).click();
  await page.getByText('Option A. Cut onboarding from six steps to three.', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Sticky note text' }).press('Escape');

  const toolbar = page.locator('.react-flow__node-toolbar');
  const lock = toolbar.getByRole('button', { name: 'Lock', exact: true });
  const unlock = toolbar.getByRole('button', { name: 'Unlock', exact: true });
  await lock.click();
  // A reason is optional and shows when the lock in the note's corner is opened.
  await page.getByRole('textbox', { name: 'Why (optional)' }).fill('Agreed in the Monday review.');
  await page.getByRole('dialog').getByRole('button', { name: 'Lock', exact: true }).click();
  const note = page.locator('.sticky-note').filter({ hasText: 'Option A. Cut onboarding from six steps to three.' });
  const corner = note.locator('.lock-corner');
  await expect(corner).toBeVisible();
  const box = (await corner.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.8);
  await expect(page.getByRole('dialog').getByText('Agreed in the Monday review.', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await unlock.click();
  await expect(corner).toHaveCount(0);
  await expect(lock).toBeEnabled();
  await lock.click();
  await page.getByRole('textbox', { name: 'Why (optional)' }).press('Enter');
  await expect(unlock).toBeEnabled();
});

test('Delete removes a clicked note, and remains a text edit after typing', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Note Editor');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'More demo boards' }).click();
  await page.getByRole('button', { name: 'Start a sample case' }).click();
  await page.getByRole('button', { name: 'Fit to content' }).click();

  const original = 'Option A. Cut onboarding from six steps to three.';
  const note = page.locator('.react-flow__node-sticky').filter({ hasText: original });
  await note.getByText(original, { exact: true }).click();
  await expect(note).toHaveClass(/\bselected\b/);
  await page.keyboard.press('Delete');
  await expect(note).toHaveCount(0);

  const toast = page.getByRole('status').filter({ hasText: 'Deleted 1 note.' });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(note).toBeVisible();

  await note.getByText(original, { exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Sticky note text' });
  await expect(editor).toBeFocused();
  await page.keyboard.type('!');
  await page.keyboard.press('Delete');
  await expect(editor).toHaveValue(`${original}!`);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Delete');
  await expect(editor).toHaveValue(original);

  await page.keyboard.press('Escape');
  await expect(note).toBeFocused();
  await page.keyboard.press('Delete');
  await expect(note).toHaveCount(0);
});

test('a sticky note fits long text while editing and after reopening the board', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Note Editor');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'More demo boards' }).click();
  await page.getByRole('button', { name: 'Start a sample case' }).click();
  await page.getByRole('button', { name: 'Fit to content' }).click();

  const original = 'Option A. Cut onboarding from six steps to three.';
  const note = page.locator('.sticky-note').filter({ hasText: original });
  const initialHeight = await note.evaluate((el) => el.clientHeight);
  await note.getByText(original, { exact: true }).click();

  const editor = page.getByRole('textbox', { name: 'Sticky note text' });
  const longText = [
    original,
    'A longer note should show its last line without scrolling.',
    'LongUnbrokenText'.repeat(15),
    'Last line of the note.',
  ].join('\n');
  await editor.fill(longText + '\n');
  await expect.poll(() => note.evaluate((el) => el.clientHeight)).toBeGreaterThan(initialHeight);
  await expect.poll(() => editor.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);

  await editor.fill(original);
  await expect.poll(() => note.evaluate((el) => el.clientHeight)).toBe(initialHeight);
  await editor.fill(longText);
  await editor.press('Escape');
  await expect(note.locator('p.sticky-copy')).toHaveText(longText);

  await page.reload();
  await page.getByRole('button', { name: 'Fit to content' }).click();
  await expect(note.locator('p.sticky-copy')).toHaveText(longText);
  await expect.poll(() => note.evaluate((el) => el.clientHeight)).toBeGreaterThan(initialHeight);
});

test('Enter in a sticky note adds a line and carries a list on', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Note Editor');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();
  await page.locator('#board-panel').getByRole('heading', { name: 'Problem', exact: true }).click();
  await page.keyboard.press('s');
  await page.keyboard.press('Enter');
  const editor = page.getByRole('textbox', { name: 'Sticky note text' });

  // Plain lines: Enter stays in the note.
  await editor.pressSequentially('Shopping');
  await editor.press('Enter');
  await expect(editor).toBeFocused();
  // A list carries on, numbers count up, an empty item ends it.
  await editor.pressSequentially('- milk');
  await editor.press('Enter');
  await editor.pressSequentially('eggs');
  await editor.press('Enter');
  await editor.press('Enter');
  await editor.pressSequentially('Steps');
  await editor.press('Enter');
  await editor.pressSequentially('1. open');
  await editor.press('Enter');
  await editor.pressSequentially('close');
  await expect(editor).toHaveValue('Shopping\n- milk\n- eggs\nSteps\n1. open\n2. close');

  // Ctrl+Enter finishes, and the lines survive a reload.
  await editor.press('Control+Enter');
  const note = page.locator('.sticky-note p.sticky-copy');
  await expect(note).toHaveText('Shopping\n- milk\n- eggs\nSteps\n1. open\n2. close');
  await page.reload();
  await expect(page.locator('.sticky-note p.sticky-copy')).toHaveText('Shopping\n- milk\n- eggs\nSteps\n1. open\n2. close');
});

test('on the board setup card one click in the Problem area starts typing, and selecting it shows an outline only', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Note Editor');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();
  const field = page.locator('#problem-field');
  await expect(field).toBeVisible();
  await expect(field).toHaveAttribute('placeholder', 'What are you working on?');
  const box = (await field.boundingBox())!;

  // One real click on the empty space to the right of the field, then type.
  await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2);
  await expect(field).toBeFocused();
  await page.keyboard.type('How might we cut drop-off?');
  await expect(field).toHaveValue('How might we cut drop-off?');

  // Selected: an outline that follows the card, with no corner handles.
  const selection = page.locator('.react-flow__node-problem .problem-card-selection');
  await expect(selection).toHaveCount(1);
  await expect(selection.locator('span')).toHaveCount(0);

  // A click on the heading row of the Problem area works too.
  await page.keyboard.press('Escape');
  await page.mouse.click(box.x + 40, box.y - 20);
  await expect(field).toBeFocused();
});

test('a name that leads two notes shows as a person on every note that mentions it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Note Editor');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'More demo boards' }).click();
  await page.getByRole('button', { name: 'Start a sample case' }).click();
  await page.getByRole('button', { name: 'Fit to content' }).click();

  const rewrite = async (from: string, to: string) => {
    await page.getByText(from, { exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Sticky note text' });
    await editor.fill(to);
    await editor.press('Escape');
  };
  const people = page.locator('.sticky-note .note-person');
  await rewrite('Option A. Cut onboarding from six steps to three.', 'Nameer Khan: Share the Sarvam Cyber deck with the group.');
  await expect(people).toHaveCount(0);
  await rewrite('Option B. Add reminders and streaks to bring people back.', 'Nameer Khan: Post the invites in the channel.');
  await expect(people).toHaveCount(2);
  await expect(people.first()).toHaveText('Nameer Khan');
  await expect(people.first()).toHaveCSS('font-weight', '500');
  await expect(people.first().locator('svg')).toHaveCount(1);
  await page.mouse.click(5, 700);
  const person = page.locator('.sticky-note').filter({ has: page.locator('.note-person') }).first();
  for (let i = 0; i < 7; i++) { const b = (await person.boundingBox())!; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.keyboard.down('Control'); await page.mouse.wheel(0, -300); await page.keyboard.up('Control'); await page.waitForTimeout(150); }
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/key-people/board.png', clip: { x: 460, y: 210, width: 420, height: 200 } });
  await rewrite('Nameer Khan: Post the invites in the channel.', 'Ask Nameer Khan about the invites.');
  await expect(people).toHaveCount(0);
});

test('a name the shared context mentions often shows as a person on notes, a passing name does not', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Note Editor');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'More demo boards' }).click();
  await page.getByRole('button', { name: 'Start a sample case' }).click();
  await page.getByRole('button', { name: 'Fit to content' }).click();

  await page.getByRole('button', { name: /^Context(?:,|$)/ }).click();
  const box = page.getByRole('textbox', { name: 'Add context' });
  await box.fill('Asha: The invite step loses people.\nRavi: Agreed.\nAsha: We test a shorter one next week.\nAsha will share the numbers.');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const question = page.getByRole('group', { name: 'Do you want to build a board?' });
  if (await question.isVisible().catch(() => false)) await question.getByRole('button', { name: 'No', exact: true }).click();
  await expect(box).toHaveValue('');

  await page.getByText('Option A. Cut onboarding from six steps to three.', { exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Sticky note text' });
  await editor.fill('Check with Asha and Ravi before we cut steps.');
  await editor.press('Escape');
  const people = page.locator('.sticky-note .note-person');
  await expect(people).toHaveCount(1);
  await expect(people).toHaveText('Asha');
});
