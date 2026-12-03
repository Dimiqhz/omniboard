import { expect, type Locator, type Page } from '@playwright/test';
import { DEMO_PROJECT_NAME } from './demo-account.ts';
import type { Stand } from './stand.ts';

const THROUGHPUT_SECTION = 'Закрыто за неделю';
const THROUGHPUT_SERIES = 'Закрыто';
const CUMULATIVE_FLOW_SECTION = 'Накопительная диаграмма потока';
const DONE_SERIES = 'Готово';

/** Finished-card totals shown by the two dashboards: all weeks of the period and the last day. */
export interface FlowTotals {
  readonly closedInPeriod: number;
  readonly doneOnLastDay: number;
}

async function valuesOfSeries(section: Locator, series: string): Promise<number[]> {
  const row = section
    .getByRole('row')
    .filter({ has: section.page().getByRole('rowheader', { name: series, exact: true }) });
  const cells = await row.getByRole('cell').allTextContents();
  const values = cells.map(Number);
  if (values.length === 0 || values.some((value) => !Number.isFinite(value))) {
    throw new Error(`The values of "${series}" are not numbers: ${cells.join(', ')}.`);
  }
  return values;
}

/**
 * Reads the demo project's throughput and cumulative flow totals from the admin analytics value
 * tables.
 */
export async function readDemoProjectFlowTotals(page: Page, stand: Stand): Promise<FlowTotals> {
  await page.goto(`${stand.adminOrigin}/analytics`);
  await expect(page.getByRole('heading', { level: 1, name: 'Аналитика' })).toBeVisible();

  const project = page.getByLabel('Проект:', { exact: true });
  await project.selectOption({ label: DEMO_PROJECT_NAME });
  await expect(project.locator('option:checked')).toHaveText(DEMO_PROJECT_NAME);
  await expect(page.locator('.dashboard')).toHaveAttribute('aria-busy', 'false');

  const weekly = await valuesOfSeries(
    page.getByRole('region', { name: THROUGHPUT_SECTION }),
    THROUGHPUT_SERIES,
  );
  const cumulative = await valuesOfSeries(
    page.getByRole('region', { name: CUMULATIVE_FLOW_SECTION }),
    DONE_SERIES,
  );
  return {
    closedInPeriod: weekly.reduce((sum, value) => sum + value, 0),
    doneOnLastDay: cumulative.at(-1) ?? 0,
  };
}
