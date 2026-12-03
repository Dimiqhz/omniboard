/** Test-only demo account password that satisfies the password policy. */
export const DEMO_SEED_TEST_PASSWORD = 'demo-seed-e2e-only-password';

interface DemoSeedEnvOverrides {
  readonly NODE_ENV?: string | undefined;
  readonly DATABASE_URL?: string | undefined;
  readonly DEMO_USER_PASSWORD?: string | undefined;
}

/** Seed command environment for the test database; an `undefined` override removes the key. */
export function demoSeedEnv(overrides: DemoSeedEnvOverrides = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'test',
    DATABASE_URL: process.env['DATABASE_URL'],
    DEMO_USER_PASSWORD: DEMO_SEED_TEST_PASSWORD,
    ...overrides,
  };
}
