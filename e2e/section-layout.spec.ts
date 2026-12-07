import { expect, test, type Page } from '@playwright/test';

// Auto-layout (user request, 6 Dec): notes never overlap, never spill out of a section, a section
// keeps the same padding on all four sides, grows as notes are added, and pushes its neighbours.

type Box = { id: string; x: number; y: number; w: number; h: number };

/** Everything on the board in canvas units (the viewport zoom divided out). */
async function geometry(page: Page) {
  return page.evaluate(() => {
    const vp = document.querySelector('.react-flow__viewport') as HTMLElement;
    const m = new DOMMatrix(getComputedStyle(vp).transform);
    const z = m.a;
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { id: (el as HTMLElement).dataset.id!, x: (r.left - m.e) / z, y: (r.top - m.f) / z, w: r.width / z, h: r.height / z };
    };
    const notes = [...document.querySelectorAll('.react-flow__node-sticky')].map(box);
    const sections = [...document.querySelectorAll('.react-flow__node-section')].map((el) => {
      const b = box(el);
      const bar = el.querySelector('.section-handle')!.getBoundingClientRect();
      return { ...b, barBottom: (bar.bottom - m.f) / z };
    });
    return { notes, sections };
  });
}

const hit = (a: Box, b: Box) => a.x < b.x + b.w - 0.5 && a.x + a.w > b.x + 0.5 && a.y < b.y + b.h - 0.5 && a.y + a.h > b.y + 0.5;
const centreIn = (n: Box, s: Box) => n.x + n.w / 2 >= s.x && n.x + n.w / 2 <= s.x + s.w && n.y + n.h / 2 >= s.y && n.y + n.h / 2 <= s.y + s.h;

async function expectTidy(page: Page) {
  await expect
    .poll(async () => {
      const { notes, sections } = await geometry(page);
      const problems: string[] = [];
      for (const a of notes) for (const b of notes) if (a.id < b.id && hit(a, b)) problems.push(`notes ${a.id} and ${b.id} overlap`);
      for (const a of sections) for (const b of sections) if (a.id < b.id && hit(a, b)) problems.push(`sections ${a.id} and ${b.id} overlap`);
      for (const s of sections) {
        const members = notes.filter((n) => centreIn(n, s));
        for (const n of notes) if (!members.includes(n) && hit(n, s)) problems.push(`loose note ${n.id} overlaps section ${s.id}`);
        if (!members.length) continue;
        const left = Math.min(...members.map((n) => n.x)) - s.x;
        const top = Math.min(...members.map((n) => n.y)) - s.barBottom;
        const right = s.x + s.w - Math.max(...members.map((n) => n.x + n.w));
        const bottom = s.y + s.h - Math.max(...members.map((n) => n.y + n.h));
        if (Math.min(left, top, right, bottom) < -0.5) problems.push(`a note spills out of ${s.id}`);
        // Same padding left, top and bottom. Right matches too when the widest row is full.
        if (Math.abs(left - bottom) > 1.5 || Math.abs(left - top) > 1.5) problems.push(`uneven padding in ${s.id}: ${left} ${top} ${bottom}`);
        if (right < left - 1.5) problems.push(`right padding too small in ${s.id}`);
      }
      return problems;
    })
    .toEqual([]);
}

async function openSample(page: Page) {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name on the board' }).fill('Layout Tester');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'More demo boards' }).click();
  await page.getByRole('button', { name: 'Start a sample case' }).click();
  await expect(page.locator('.react-flow__node-section').first()).toBeVisible();
  await expect(async () => {
    await page.getByRole('button', { name: 'Fit to content' }).click();
    await expect(page.locator('.react-flow__node-section[data-id="s-facts"]')).toBeInViewport({timeout:1500});
  }).toPass({timeout:10000});
}

/** Drag with real pointer events, from a node's middle to a point in canvas units. */
async function dragNode(page: Page, id: string, to: { x: number; y: number }) {
  const el = page.locator(`.react-flow__node[data-id="${id}"]`);
  const b = (await el.boundingBox())!;
  const target = await page.evaluate(({ x, y }) => {
    const m = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')!).transform);
    return { x: x * m.a + m.e, y: y * m.a + m.f };
  }, to);
  await page.mouse.move(b.x + b.width / 2, b.y + 24);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 10, b.y + 34, { steps: 3 });
  await page.mouse.move(target.x, target.y, { steps: 12 });
  await page.mouse.up();
}

test('sections lay out their notes with even padding and nothing overlaps', async ({ page }) => {
  await openSample(page);
  await expectTidy(page);
});

test('dropping a note into a section grows it, pushes what is below, and Undo puts it back', async ({ page }) => {
  await openSample(page);
  await expectTidy(page);
  const before = await geometry(page);
  // The widest section takes a note from another one, dropped near its bottom edge.
  const sections = [...before.sections].sort((a, b) => a.y - b.y || a.x - b.x);
  const target = sections[0];
  const members = (s: Box, notes: Box[]) => notes.filter((n) => centreIn(n, s));
  const donor = sections.find((s) => s.id !== target.id && members(s, before.notes).length > 1)!;
  const mover = members(donor, before.notes)[0];
  const startCount = members(target, before.notes).length;
  await dragNode(page, mover.id, { x: target.x + target.w - 60, y: target.y + target.h - 40 });

  await expectTidy(page);
  const after = await geometry(page);
  const grown = after.sections.find((s) => s.id === target.id)!;
  expect(members(grown, after.notes).map((n) => n.id)).toContain(mover.id);
  expect(members(grown, after.notes)).toHaveLength(startCount + 1);
  // Whatever sat below the target section in its column kept its gap.
  for (const s of before.sections) {
    if (s.id === target.id || s.y < target.y + target.h || s.x >= target.x + target.w || s.x + s.w <= target.x) continue;
    const now = after.sections.find((x) => x.id === s.id)!;
    expect(Math.round(now.y - (grown.y + grown.h))).toBe(Math.round(s.y - (target.y + target.h)));
  }

  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => members(donor, (await geometry(page)).notes).map((n) => n.id)).toContain(mover.id);
  await expectTidy(page);
});

test('typing a long note grows its section instead of spilling', async ({ page }) => {
  await openSample(page);
  const { sections, notes } = await geometry(page);
  const s = sections.find((x) => notes.some((n) => centreIn(n, x)))!;
  const n = notes.find((x) => centreIn(x, s))!;
  const node = page.locator(`.react-flow__node[data-id="${n.id}"] .sticky-note`);
  await node.dblclick();
  const editor = page.getByRole('textbox', { name: 'Sticky note text' });
  await editor.press('End');
  await editor.pressSequentially(' More detail on this point, so the note needs several more lines than before to hold it.', { delay: 2 });
  await editor.press('Escape');
  await expectTidy(page);
  const grown = (await geometry(page)).sections.find((x) => x.id === s.id)!;
  expect(grown.h).toBeGreaterThan(s.h);
});

test('a new loose note never lands on top of another', async ({ page }) => {
  await openSample(page);
  const { notes, sections } = await geometry(page);
  const loose = notes.find((n) => !sections.some((s) => centreIn(n, s)));
  // Drop a section's note half over a loose note (or a section edge when there is none).
  const s = sections[0];
  const mover = notes.find((n) => centreIn(n, s))!;
  const spot = loose ? { x: loose.x + loose.w / 2 + 40, y: loose.y + loose.h / 2 + 30 } : { x: s.x + s.w + 20, y: s.y + 60 };
  await dragNode(page, mover.id, spot);
  await expectTidy(page);
});
