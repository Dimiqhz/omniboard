import { describe, expect, it } from 'vitest';
import { assertSeedAllowed, DemoSeedRefusedError, main } from './seed-demo-history.js';

describe('assertSeedAllowed', () => {
  it('refuses to run in production', () => {
    expect(() => {
      assertSeedAllowed({ NODE_ENV: 'production' });
    }).toThrow(DemoSeedRefusedError);
  });

  it.each(['development', 'test', undefined])('allows NODE_ENV=%s', (nodeEnv) => {
    expect(() => {
      assertSeedAllowed({ NODE_ENV: nodeEnv });
    }).not.toThrow();
  });
});

describe('demo:history main', () => {
  it('refuses in production before it reads the database settings', async () => {
    await expect(main({ NODE_ENV: 'production' })).rejects.toBeInstanceOf(DemoSeedRefusedError);
  });

  it('names the keys that are wrong and never their values', async () => {
    const secret = 'not-a-url-with-secret-password';

    const failure = main({ DATABASE_URL: secret, DEMO_HISTORY_SEED: 'abc' });

    await expect(failure).rejects.toThrow('DATABASE_URL, DEMO_HISTORY_SEED');
    await expect(failure).rejects.not.toThrow(secret);
  });

  it('needs the database URL', async () => {
    await expect(main({})).rejects.toThrow('DATABASE_URL');
  });
});
