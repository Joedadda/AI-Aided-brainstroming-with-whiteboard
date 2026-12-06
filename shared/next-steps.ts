/*
  Next steps by work area (user, 6 Dec): twenty action items in one "Next steps" section was a wall
  to sort through. The model gives each step a theme; this turns them into sections. Pure, tested in
  next-steps.test.ts.
*/

export const STEPS_TITLE = 'Next steps';
/** At or under this many steps, one section reads fine and splitting it only adds headers. */
export const SPLIT_FROM = 7;
const OTHER = 'Other';

export interface StepGroup<T> {
  title: string;
  steps: T[];
}

const key = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ');

/**
  Groups in the order their first step appears, "Other" last. Themes with a single step join
  "Other" so a group is never one note under its own header. Falls back to one group when there
  are few steps or the themes do not split them.
*/
export function groupSteps<T extends { theme?: string }>(steps: T[]): StepGroup<T>[] {
  if (!steps.length) return [];
  const one = [{ title: STEPS_TITLE, steps }];
  if (steps.length < SPLIT_FROM) return one;
  const byKey = new Map<string, { name: string; steps: T[] }>();
  for (const s of steps) {
    const name = s.theme?.trim() || OTHER;
    const k = key(name) === key(OTHER) ? key(OTHER) : key(name);
    const g = byKey.get(k) ?? byKey.set(k, { name: k === key(OTHER) ? OTHER : name, steps: [] }).get(k)!;
    g.steps.push(s);
  }
  const named: { name: string; steps: T[] }[] = [];
  const other: T[] = [];
  for (const [k, g] of byKey) {
    if (k === key(OTHER) || g.steps.length < 2) other.push(...g.steps);
    else named.push(g);
  }
  if (named.length < 2 && other.length >= steps.length / 2) return one;
  const groups = named.map((g) => ({ title: `${STEPS_TITLE}: ${g.name}`, steps: g.steps }));
  if (other.length) groups.push({ title: `${STEPS_TITLE}: ${OTHER}`, steps: other });
  return groups;
}
