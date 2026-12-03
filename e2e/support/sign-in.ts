import { expect, type Page } from '@playwright/test';
import type { DemoAccount } from './demo-account.ts';
import type { Stand } from './stand.ts';

function escapeForRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Signs in through the API login page as an anonymous visitor and waits for the redirect back to a
 * board.
 * The password is set with `evaluate` so it never appears in Playwright step titles, logs or
 * reports.
 */
export async function signInThroughApiLoginPage(
  page: Page,
  stand: Stand,
  account: DemoAccount,
): Promise<void> {
  await page.goto(`${stand.workspaceOrigin}/`);
  await expect(page).toHaveURL(new RegExp(`^${escapeForRegExp(stand.apiOrigin)}/auth/login\\?`));
  await expect(page.getByRole('heading', { level: 1, name: 'Вход' })).toBeVisible();

  await page.getByLabel('Email', { exact: true }).fill(account.email);
  await page
    .getByLabel('Пароль', { exact: true })
    .evaluate((input: HTMLInputElement, value: string) => {
      input.value = value;
    }, account.password);
  await page.getByRole('button', { name: 'Войти' }).click();

  await expect(page).toHaveURL(
    new RegExp(`^${escapeForRegExp(stand.workspaceOrigin)}/boards/[0-9a-f-]{36}$`),
  );
}
