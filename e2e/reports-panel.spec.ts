import { expect, test, type Page } from '@playwright/test';

// User request, 6 Dec: placing a note between the sections and Reports must not push Reports and
// Decisions to the right, and both are reachable from a sidebar tab.

async function openExample(page: Page) {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Reports Tester');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'See a finished example' }).click();
  await expect(page.locator('.react-flow__node[data-id="reports"]')).toBeVisible();
}

/** A node's box in canvas units, from its own position (unaffected by a zoom still animating). */
const boxOf = (page: Page, id: string) =>
  page.evaluate((id) => {
    const el = document.querySelector(`.react-flow__node[data-id="${id}"]`) as HTMLElement;
    const m = new DOMMatrix(getComputedStyle(el).transform);
    return { x: Math.round(m.e), y: Math.round(m.f), w: el.offsetWidth, h: el.offsetHeight };
  }, id);

test('a note placed next to Reports leaves Reports and Decisions where they are', async ({ page }) => {
  await openExample(page);
  await page.getByRole('button', { name: 'Fit to content' }).click();
  await page.waitForTimeout(700); // let the zoom finish before turning canvas units into screen points
  const reports = await boxOf(page, 'reports');
  const decision = await boxOf(page, 'decision');

  // Place a note with the sticky tool just left of Reports, in the gap after the sections.
  await page.getByRole('button', { name: 'Sticky note (S)', exact: true }).click();
  const at = await page.evaluate(({ x, y }) => {
    const m = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')!).transform);
    return { x: x * m.a + m.e, y: y * m.a + m.f };
  }, { x: reports.x - 60, y: reports.y + 200 });
  const before = await page.locator('.react-flow__node-sticky').count();
  await page.mouse.click(at.x, at.y);
  const editor = page.getByRole('textbox', { name: 'Sticky note text' });
  await editor.fill('A note beside Reports.');
  await editor.press('Escape');
  await expect(page.locator('.react-flow__node-sticky')).toHaveCount(before + 1);

  expect(await boxOf(page, 'reports')).toMatchObject({ x: reports.x, y: reports.y });
  expect(await boxOf(page, 'decision')).toMatchObject({ x: decision.x, y: decision.y });
  // The new note was moved clear of Reports instead.
  const note = await page.locator('.react-flow__node-sticky', { hasText: 'A note beside Reports.' }).getAttribute('data-id');
  const n = await boxOf(page, note!);
  const now = await boxOf(page, 'reports');
  expect(n.x + n.w <= now.x || n.x >= now.x + now.w || n.y + n.h <= now.y || n.y >= now.y + now.h).toBe(true);

  // Still there after a reload.
  await page.reload();
  await expect(page.locator('.react-flow__node[data-id="reports"]')).toBeVisible();
  expect(await boxOf(page, 'reports')).toMatchObject({ x: reports.x, y: reports.y });
});

test('Open report on a board report card is the white secondary button and opens the report', async ({ page }) => {
  await openExample(page);
  const card = page.locator('.react-flow__node[data-id="reports"]');
  const open = card.getByRole('button', { name: /^Open report / }).first();
  await open.scrollIntoViewIfNeeded();
  // Secondary: white, with a border (user, 10 Dec), not an underlined text link.
  const look = await open.evaluate((el) => {
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, border: s.borderTopWidth, height: el.getBoundingClientRect().height };
  });
  expect(look.bg).toBe('rgb(255, 255, 255)');
  expect(look.border).toBe('1px');
  await card.screenshot({ path: test.info().outputPath('reports-card.png') });
  await open.click();
  await expect(page).toHaveURL(/\/report\//);
});

test('the sidebar tab shows Reports and Decisions and finds them on the board', async ({ page }) => {
  await openExample(page);
  const rail = page.getByRole('navigation', { name: 'Sidebar panels' });
  await rail.getByRole('button', { name: 'Reports and decisions', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Reports and decisions' });
  await expect(panel.getByRole('heading', { level: 3, name: /^Reports/ })).toBeVisible();
  await expect(panel.getByRole('heading', { level: 3, name: /^Decisions/ })).toBeVisible();
  await expect(panel.getByTestId('report-card').first()).toBeVisible();
  // No "Approved report" banner, and Decisions come before Reports (review, 7 Dec).
  await expect(panel.getByText('Approved report')).toHaveCount(0);
  const headings = await panel.getByRole('heading', { level: 3 }).allTextContents();
  expect(headings.findIndex((h) => h.startsWith('Decisions'))).toBeLessThan(headings.findIndex((h) => h.startsWith('Reports')));
  // Sidebar rows show only the title, who made it, and (decisions) Scrap or Restore (user, 7 and 10 Dec).
  await expect(panel.getByRole('button', { name: 'Lock a decision', exact: true })).toHaveCount(0);
  const decision = panel.getByRole('article').first();
  await expect(decision.getByRole('link')).toHaveCount(1);
  await expect(decision.getByRole('button', { name: /^(Scrap|Restore)$/ })).toBeVisible();
  await expect(decision.getByText(/^Locked by |^From .+ call$|notes behind it|^Section: /)).toHaveCount(0);
  const report = panel.getByTestId('report-card').first();
  await expect(report.getByRole('checkbox')).toHaveCount(0);
  await expect(report.getByText(/^From |\d+ notes?$/)).toHaveCount(0);
  await expect(panel.getByText('Tick one or more reports to start a decision.')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: /^Open report / }).first()).toBeVisible();

  // Headings keep unique ids now that the lists render twice.
  const ids = await page.locator('[id]').evaluateAll((els) => els.map((e) => e.id));
  expect(ids.length).toBe(new Set(ids).size);

  await page.getByRole('button', { name: 'Find Reports and decisions on the board' }).click();
  await expect(page.locator('.react-flow__node[data-id="reports"]')).toBeInViewport();

  // A second click on the open tab folds the panel, as the other tabs do.
  await rail.getByRole('button', { name: 'Reports and decisions', exact: true }).click();
  await expect(panel).toBeHidden();
});
