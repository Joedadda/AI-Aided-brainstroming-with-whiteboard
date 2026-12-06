import { expect, test } from '@playwright/test';
import type { MeetingDraftView } from '../shared/meeting-schema.ts';

test('a meeting note opens a short source preview and dismisses without blocking the board', async ({ page }, testInfo) => {
  const evidence = 'Share the 200 and 1,500 account lists with the group.';
  const unrelated = 'Post the Republic TV and Business Standard invitations in the events channel.';
  const noteText = 'Mira: Share the 200 and 1,500 account lists.';
  await page.route('**/api/meetings/*/session', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/^event: done\ndata: (.+)$/m, (_, json: string) => {
      const result = JSON.parse(json) as { draft: MeetingDraftView };
      const note = result.draft.sections[0].notes[0];
      note.text = noteText;
      // These consecutive turns by Mira are one real source passage.
      note.sourceIds = ['S1'];
      return `event: done\ndata: ${JSON.stringify(result)}`;
    });
    await route.fulfill({ response, body });
  });
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Meeting Reader');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();
  await page.getByRole('button', { name: 'Add context', exact: true }).click();
  await page.getByRole('textbox', { name: 'Add context' }).fill([
    `Mira: ${unrelated}`,
    `Mira: ${evidence}`,
    'Mira: Review the homepage announcement and send feedback by Friday.',
    'Dev: The website needs industry pages with examples for the enterprise launch.',
  ].join('\n'));
  await page.getByRole('button', { name: /^Kind: (Text|Meeting)/ }).click();
  await page.getByRole('menuitem', { name: 'Meeting' }).click();
  await page.getByRole('button', { name: 'Add and build notes' }).click();
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await page.getByRole('dialog', { name: /^Session from/ }).getByRole('button', { name: 'Add to board' }).click();
  await page.getByRole('button', { name: 'Fit to content' }).click();

  const note = page.locator('.sticky-note').filter({ hasText: noteText });
  const trigger = note.getByRole('button', { name: 'From meeting', exact: true });
  const boardTitle = page.getByRole('textbox', { name: 'Board title' });
  await trigger.click();
  await expect(page.getByText(evidence, { exact: false }).last()).toBeVisible();
  await boardTitle.click();
  await expect(boardTitle).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');

  const popup = page.getByRole('dialog', { name: /^From / });
  await trigger.press('Enter');
  await expect(popup).toContainText(evidence);
  await expect(popup).not.toContainText(unrelated);
  await popup.screenshot({ path: testInfo.outputPath('short-preview.png') });
  await popup.getByRole('button', { name: 'Show source' }).click();
  await expect(popup).toContainText(unrelated);
  await popup.getByRole('button', { name: 'Hide source' }).click();
  await expect(popup).not.toContainText(unrelated);
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(popup).toBeVisible();
  const pane = page.locator('.react-flow__pane');
  await pane.click({ position: { x: 30, y: 30 } });
  await expect(popup).toBeHidden();
});
