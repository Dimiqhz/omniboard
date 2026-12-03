import { describe, expect, it } from 'vitest';
import { DemoSeedRefusedError } from './seed-demo-history.js';
import { main } from './seed-demo.js';

const VALID_URL = 'postgresql://seed-user:url-secret-value@127.0.0.1:1/omniboard';
const VALID_PASSWORD = 'a-long-demo-password';

describe('seed main', () => {
  it('refuses in production before it reads anything else', async () => {
    await expect(main({ NODE_ENV: 'production' })).rejects.toBeInstanceOf(DemoSeedRefusedError);
  });

  it('names the missing keys', async () => {
    await expect(main({})).rejects.toThrow('DATABASE_URL, DEMO_USER_PASSWORD');
  });

  it('refuses a password the policy rejects and does not print it', async () => {
    const tooShort = 'short-pass';

    const failure = main({ DATABASE_URL: VALID_URL, DEMO_USER_PASSWORD: tooShort });

    await expect(failure).rejects.toThrow('DEMO_USER_PASSWORD');
    await expect(failure).rejects.not.toThrow(tooShort);
    await expect(failure).rejects.not.toThrow('DATABASE_URL');
  });

  it('does not print a malformed database URL', async () => {
    const secret = 'not-a-url-with-secret-password';

    const failure = main({ DATABASE_URL: secret, DEMO_USER_PASSWORD: VALID_PASSWORD });

    await expect(failure).rejects.toThrow('DATABASE_URL');
    await expect(failure).rejects.not.toThrow(secret);
    await expect(failure).rejects.not.toThrow('DEMO_USER_PASSWORD');
  });
});
