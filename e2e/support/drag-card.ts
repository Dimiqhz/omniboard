import type { Locator, Page } from '@playwright/test';

const ACTIVATION_STEPS = 4;
const TRAVEL_STEPS = 25;
const ACTIVATION_OFFSET_PX = 12;
const DROP_OFFSET_FROM_LIST_TOP_PX = 24;

async function boxOf(
  target: Locator,
): Promise<{ x: number; y: number; width: number; height: number }> {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (box === null) throw new Error('The drag target has no box on the page.');
  return box;
}

/**
 * Drags a card like a person: press, pass the dnd-kit activation distance, move to the top of the
 * target list in small steps, release.
 */
export async function dragCardToList(page: Page, card: Locator, list: Locator): Promise<void> {
  const from = await boxOf(card);
  const startX = from.x + from.width / 2;
  const startY = from.y + from.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + ACTIVATION_OFFSET_PX, startY + ACTIVATION_OFFSET_PX, {
    steps: ACTIVATION_STEPS,
  });

  const to = await boxOf(list);
  await page.mouse.move(to.x + to.width / 2, to.y + DROP_OFFSET_FROM_LIST_TOP_PX, {
    steps: TRAVEL_STEPS,
  });
  await page.mouse.up();
}
