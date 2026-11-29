/**
 * Test-only values for the authentication keys that the config schema requires without a default.
 * No deployment uses this secret.
 */
export const TEST_AUTH_ENV = {
  JWT_ACCESS_SECRET: 'e2e-only-access-secret-0123456789abcdef',
  API_PUBLIC_ORIGIN: 'http://127.0.0.1:3000',
  AUTH_ALLOWED_ORIGINS: 'http://127.0.0.1:5173,http://127.0.0.1:4200',
} as const;
