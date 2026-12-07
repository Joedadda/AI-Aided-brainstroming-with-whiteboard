import type { Page } from '@playwright/test';

export async function clickExposedBoard(page: Page, x: number, y: number) {
  const coveredWidth = await page.locator('#board-panel').evaluate((panel) => panel.offsetWidth);
  await page.locator('.react-flow__pane').click({ position: { x: coveredWidth + x, y } });
}
