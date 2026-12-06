import { expect, test } from '@playwright/test';
import type { MeetingDraftView } from '../shared/meeting-schema.ts';

// User, 6 Dec: twenty next steps in one tall section was a wall. Themed steps become their own
// sections, and a long section grows sideways as well as down.

const STEPS: [string, string, string][] = [
  ['Nameer', 'Share the 200 and 1,500 account lists', 'Accounts'],
  ['Nameer', 'Hold the LinkedIn strategy call on December 3', 'LinkedIn'],
  ['Speaker 3', 'Connect with Jayesh on LinkedIn ABM', 'LinkedIn'],
  ['Disha', 'Build a case study pipeline of 20 to 30 names', 'Case studies'],
  ['Disha', 'Update the social calendar with case studies', 'Case studies'],
  ['Debarshi', 'Fix the use-cases slug', 'Website'],
  ['Debarshi', 'Propose nav bar options', 'Website'],
  ['Debarshi', 'Deliver agent hub discovery options', 'Website'],
  ['Speaker 1', 'Post the invites in the Pratyush channel', 'Events'],
];

test('many next steps split into sections by theme', async ({ page }) => {
  await page.route('**/api/meetings/*/session', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/^event: done\ndata: (.+)$/m, (_, json: string) => {
      const result = JSON.parse(json) as { draft: MeetingDraftView };
      const [source] = result.draft.sections[0].notes[0].passages;
      result.draft.nextSteps = STEPS.map(([owner, text, theme]) => ({ owner, text, theme, sourceIds: [source.id], passages: [source] }));
      return `event: done\ndata: ${JSON.stringify(result)}`;
    });
    await route.fulfill({ response, body });
  });
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Steps Owner');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new board' }).click();
  await page.getByRole('button', { name: 'Add meeting context', exact: true }).click();
  await page.getByRole('textbox', { name: 'Add context' }).fill([
    'Marketing is moving to enterprise first.',
    'The website needs industry pages by early January.',
    'Events: twelve roadshows in Q1 across Indian cities.',
    'Case studies need a pipeline of 20 to 30 names.',
  ].map((l) => `- ${l}`).join('\n'));
  await page.getByRole('button', { name: 'Add and build notes' }).click();
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: /^Session from/ });
  for (const t of ['Next steps: LinkedIn', 'Next steps: Case studies', 'Next steps: Website', 'Next steps: Other']) {
    await expect(sheet.getByRole('region', { name: t, exact: true })).toBeVisible();
  }
  await expect(sheet.getByRole('region', { name: 'Next steps', exact: true })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Add to board' }).click();
  await page.getByRole('button', { name: 'Fit to content' }).click();
  await expect(page.getByText('Debarshi: Fix the use-cases slug', { exact: true })).toBeVisible();
  await expect(page.getByText('Next steps: Website', { exact: true }).first()).toBeVisible();
});
