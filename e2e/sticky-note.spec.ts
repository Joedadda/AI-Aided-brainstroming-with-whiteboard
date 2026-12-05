import { expect, test } from '@playwright/test';
import type { MeetingDraftView } from '../shared/meeting-schema.ts';

test('blank board offers both context sources and a meeting fills the Problem', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Facilitator');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();

  const meeting = page.getByRole('region', { name: 'Add meeting context' });
  const other = page.getByRole('region', { name: 'Add other context' });
  await expect(meeting).toBeInViewport();
  await expect(other).toBeInViewport();
  await other.getByRole('button', { name: 'Add other context' }).click();
  await expect(page.getByRole('textbox', { name: 'Add context' })).toBeVisible();
  await other.getByRole('button', { name: 'Skip other context' }).click();
  await expect(other).toHaveCount(0);
  await meeting.getByRole('button', { name: 'Add meeting context' }).click();
  await page.getByRole('textbox', { name: 'Meeting transcript or summary' }).fill([
    'WEBVTT',
    '00:00.000 --> 00:06.000\n<v Mira>The critique focused on the onboarding screen and the labels used on its first two steps.',
    '00:06.000 --> 00:12.000\n<v Dev>The progress indicator is too subtle and people missed the step count when reviewing the prototype.',
    '00:12.000 --> 00:18.000\n<v Mira>We also noticed the primary action and the skip link are hard to distinguish at a glance.',
    '00:18.000 --> 00:24.000\n<v Dev>The welcome headline is clear. Mira will revise the skip link by Friday.',
  ].join('\n\n'));
  await page.getByRole('button', { name: 'Add and build session' }).click();
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  const proposed = page.getByRole('textbox', { name: 'Problem statement' });
  await expect(proposed).toHaveValue(/\?$/);
  const question = await proposed.inputValue();
  await expect(page.getByRole('button', { name: /Next steps/ })).toBeVisible();
  await page.getByRole('button', { name: 'Add to board' }).click();
  await expect(page.locator('#problem-field')).toHaveValue(question);
  await expect(page.getByText('Mira: revise the skip link by Friday.', { exact: true })).toBeVisible();
  await expect(meeting).toHaveCount(0);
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
  await page.getByRole('button', { name: 'Add meeting context', exact: true }).click();
  await page.getByRole('textbox', { name: 'Meeting transcript or summary' }).fill([
    'The onboarding team wants to know whether people see the current skip link.',
    'The existing progress counter is visible on the welcome screen only.',
    'The next test will use the existing onboarding screens and new participants.',
  ].map((line) => `- ${line}`).join('\n'));
  await page.getByRole('button', { name: 'Add and build session' }).click();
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
  await group.getByRole('button', { name: /^Testing/ }).press('Enter');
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

test('the first written note clears the blank-board context prompts', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Note Editor');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();
  const meeting = page.getByRole('region', { name: 'Add meeting context' });
  const other = page.getByRole('region', { name: 'Add other context' });
  await expect(meeting).toBeVisible();
  await expect(other).toBeVisible();
  await page.locator('#board-panel').getByRole('heading', { name: 'Problem', exact: true }).click();
  await page.keyboard.press('s');
  await page.keyboard.press('Enter');
  const editor = page.getByRole('textbox', { name: 'Sticky note text' });
  await editor.fill('Start with the onboarding critique.');
  await editor.press('Escape');
  const paper = await page.locator('.sticky-note').getAttribute('data-color');
  await expect(page.getByRole('button', { name: 'Sticky note (S)', exact: true }).locator('svg path').first())
    .toHaveAttribute('fill', `var(--color-paper-${paper})`);
  await expect(meeting).toHaveCount(0);
  await expect(other).toHaveCount(0);
  await expect(page.locator('#problem-field')).toBeVisible();
  await page.reload();
  await expect(page.locator('#problem-field')).toBeVisible();
  await expect(meeting).toHaveCount(0);
  await expect(other).toHaveCount(0);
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
  await unlock.click();
  await expect(lock).toBeEnabled();
  await lock.click();
  await expect(unlock).toBeEnabled();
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
