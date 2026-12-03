import { expect, test, type Page } from '@playwright/test';
import {
  COLUMN_DONE,
  COLUMN_REVIEW,
  DEMO_BOARD_NAME,
  DEMO_CANVAS_NAME,
  DEMO_CHANNEL_NAME,
  DEMO_PROJECT_NAME,
  demoOwnerAccount,
} from './support/demo-account.ts';
import { dragCardToList } from './support/drag-card.ts';
import { readDemoProjectFlowTotals } from './support/flow-totals.ts';
import { signInThroughApiLoginPage } from './support/sign-in.ts';
import { standFromEnvironment } from './support/stand.ts';

const FLOW_REFRESH_TIMEOUT_MS = 30_000;
const FLOW_REFRESH_INTERVALS_MS = [1_000, 2_000, 3_000];
const LOGIN_PAGE_PATH = '/auth/login';

const stand = standFromEnvironment(process.env);
const owner = demoOwnerAccount(process.env);

function boardHeading(page: Page) {
  return page.getByRole('heading', { level: 1, name: new RegExp(DEMO_BOARD_NAME) });
}

test('signs in once, moves a card to Done and shows it in a second tab and in the analytics', async ({
  context,
  page,
}) => {
  const loginPageRequests: string[] = [];

  await test.step('the workspace sends an anonymous visitor to the API login page and takes the user back', async () => {
    await signInThroughApiLoginPage(page, stand, owner);
    context.on('request', (request) => {
      if (request.isNavigationRequest() && new URL(request.url()).pathname === LOGIN_PAGE_PATH) {
        loginPageRequests.push(request.url());
      }
    });
  });

  await test.step('the demo board is open', async () => {
    await page.getByRole('button', { name: 'Сменить доску' }).click();
    await page
      .getByRole('menuitemradio', { name: `${DEMO_PROJECT_NAME} / ${DEMO_BOARD_NAME}` })
      .click();
    await expect(boardHeading(page)).toBeVisible();
    await expect(page).toHaveURL(/\/boards\/[0-9a-f-]{36}$/);
  });

  const mirror = await context.newPage();
  const mirrorNavigations: string[] = [];

  await test.step('the second tab opens the same board', async () => {
    await mirror.goto(page.url());
    await expect(boardHeading(mirror)).toBeVisible();
    mirror.on('framenavigated', (frame) => {
      if (frame === mirror.mainFrame()) mirrorNavigations.push(frame.url());
    });
  });

  const admin = await context.newPage();
  let totalsBefore = { closedInPeriod: 0, doneOnLastDay: 0 };

  await test.step('the admin opens without asking for the password again and shows the numbers before the move', async () => {
    totalsBefore = await readDemoProjectFlowTotals(admin, stand);
    expect(loginPageRequests).toEqual([]);
  });

  const review = page.getByRole('region', { name: COLUMN_REVIEW, exact: true });
  const done = page.getByRole('region', { name: COLUMN_DONE, exact: true });
  const mirrorDone = mirror.getByRole('region', { name: COLUMN_DONE, exact: true });
  let cardName = '';

  await test.step('a card from the review column is dragged to Done in the first tab', async () => {
    const card = review.getByRole('button', { name: /^Карточка / }).first();
    await expect(card).toBeVisible();
    cardName = (await card.getAttribute('aria-label')) ?? '';
    expect(cardName).not.toBe('');

    await dragCardToList(page, card, done.locator('.ob-card-list'));

    await expect(done.getByRole('button', { name: cardName, exact: true })).toBeVisible();
    await expect(review.getByRole('button', { name: cardName, exact: true })).toHaveCount(0);
  });

  await test.step('the second tab shows the card in Done without a reload', async () => {
    await expect(mirrorDone.getByRole('button', { name: cardName, exact: true })).toBeVisible();
    expect(mirrorNavigations).toEqual([]);
  });

  await test.step('after a reload the throughput and cumulative flow dashboards show one more', async () => {
    await expect
      .poll(() => readDemoProjectFlowTotals(admin, stand), {
        timeout: FLOW_REFRESH_TIMEOUT_MS,
        intervals: FLOW_REFRESH_INTERVALS_MS,
      })
      .toEqual({
        closedInPeriod: totalsBefore.closedInPeriod + 1,
        doneOnLastDay: totalsBefore.doneOnLastDay + 1,
      });
    expect(loginPageRequests).toEqual([]);
  });

  await test.step('the demo canvas opens', async () => {
    await page
      .getByRole('navigation', { name: 'Рабочее пространство' })
      .getByRole('link', { name: 'Холст' })
      .click();
    await page.getByLabel('Проект', { exact: true }).selectOption({ label: DEMO_PROJECT_NAME });
    await page.getByRole('link', { name: DEMO_CANVAS_NAME, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: DEMO_CANVAS_NAME })).toBeVisible();
    await expect(page.locator('.react-flow__node').first()).toBeVisible();
  });

  await test.step('a chat channel opens with messages in it', async () => {
    await page
      .getByRole('navigation', { name: 'Рабочее пространство' })
      .getByRole('link', { name: 'Чат' })
      .click();
    await page.getByLabel('Проект', { exact: true }).selectOption({ label: DEMO_PROJECT_NAME });
    await page
      .getByRole('navigation', { name: 'Каналы' })
      .getByRole('link', { name: new RegExp(DEMO_CHANNEL_NAME) })
      .click();
    const log = page.getByRole('log', { name: `Сообщения канала ${DEMO_CHANNEL_NAME}` });
    await expect(log).toContainText('Лимиты по доскам готовы');
    await expect(log).toContainText('Прогнали, повторное использование токена');
  });

  await test.step('the admin lists the pipelines of the demo source', async () => {
    await admin.goto(`${stand.adminOrigin}/cicd`);
    await expect(admin.getByRole('heading', { level: 1, name: 'CI/CD' })).toBeVisible();
    await admin.getByLabel('Проект:', { exact: true }).selectOption({ label: DEMO_PROJECT_NAME });
    await expect(admin.getByText('Демо-источник: токен не задан')).toBeVisible();
    await expect(
      admin.getByRole('table', { name: 'Пайплайны' }).locator('tbody tr'),
    ).not.toHaveCount(0);
    expect(loginPageRequests).toEqual([]);
  });
});
