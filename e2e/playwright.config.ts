import { resolve } from 'node:path';
import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test';
import {
  REPOSITORY_ROOT,
  apiEnvironment,
  assertDemoEnvironment,
  hostResolverArgs,
  loadRepositoryEnvironment,
  resolveStand,
  workspaceEnvironment,
} from './support/stand.ts';

const FIRST_BUILD_TIMEOUT_MS = 240_000;
const TEST_TIMEOUT_MS = 180_000;
const EXPECT_TIMEOUT_MS = 15_000;
const DESKTOP_VIEWPORT = { width: 1600, height: 1000 } as const;

loadRepositoryEnvironment();
assertDemoEnvironment(process.env);
const stand = await resolveStand(process.env);

const webServer: NonNullable<PlaywrightTestConfig['webServer']> = [
  {
    name: 'api',
    command: 'npm run build -w services/api && npm run start -w services/api',
    cwd: REPOSITORY_ROOT,
    url: `${stand.apiOrigin}/health`,
    env: apiEnvironment(stand),
    reuseExistingServer: false,
    timeout: FIRST_BUILD_TIMEOUT_MS,
  },
  {
    name: 'workspace',
    command: `npm run dev -w apps/workspace -- --port ${String(stand.ports.workspace)} --strictPort`,
    cwd: REPOSITORY_ROOT,
    url: stand.workspaceOrigin,
    env: workspaceEnvironment(stand),
    reuseExistingServer: false,
    timeout: FIRST_BUILD_TIMEOUT_MS,
  },
  {
    name: 'admin',
    command: `npm run dev -w apps/admin -- --port ${String(stand.ports.admin)}`,
    cwd: REPOSITORY_ROOT,
    url: stand.adminOrigin,
    env: { NG_CLI_ANALYTICS: 'false' },
    reuseExistingServer: false,
    timeout: FIRST_BUILD_TIMEOUT_MS,
  },
];

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  globalSetup: './global-setup.ts',
  outputDir: resolve(import.meta.dirname, 'test-results'),
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: process.env.CI !== undefined,
  timeout: TEST_TIMEOUT_MS,
  expect: { timeout: EXPECT_TIMEOUT_MS },
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: resolve(import.meta.dirname, 'playwright-report') }],
  ],
  use: {
    trace: 'off',
    video: 'off',
    screenshot: 'only-on-failure',
    viewport: DESKTOP_VIEWPORT,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], launchOptions: { args: hostResolverArgs(stand) } },
    },
  ],
  webServer,
});
