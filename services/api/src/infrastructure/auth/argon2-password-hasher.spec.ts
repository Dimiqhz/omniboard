import { describe, expect, it } from 'vitest';
import { DUMMY_PASSWORD_HASH } from '../../application/auth/dummy-password-hash.js';
import {
  ARGON2_MEMORY_COST_KIB,
  ARGON2_PARALLELISM,
  ARGON2_TIME_COST,
  Argon2PasswordHasher,
} from './argon2-password-hasher.js';

const PASSWORD = 'correct horse battery staple';

describe('Argon2PasswordHasher', () => {
  const hasher = new Argon2PasswordHasher();

  it('produces an argon2id hash with the OWASP parameters', async () => {
    const hash = await hasher.hash(PASSWORD);

    expect(hash).toMatch(
      new RegExp(
        `^\\$argon2id\\$v=19\\$m=${String(ARGON2_MEMORY_COST_KIB)},t=${String(ARGON2_TIME_COST)},p=${String(ARGON2_PARALLELISM)}\\$`,
      ),
    );
    expect(hash).not.toContain(PASSWORD);
  });

  it('salts every hash: the same password gives different hashes', async () => {
    const [first, second] = await Promise.all([hasher.hash(PASSWORD), hasher.hash(PASSWORD)]);

    expect(first).not.toBe(second);
  });

  it('accepts the right password and rejects a wrong one', async () => {
    const hash = await hasher.hash(PASSWORD);

    await expect(hasher.verify(hash, PASSWORD)).resolves.toBe(true);
    await expect(hasher.verify(hash, `${PASSWORD}!`)).resolves.toBe(false);
  });

  it('keeps unicode passwords apart', async () => {
    const hash = await hasher.hash('пароль-Ёж-2026');

    await expect(hasher.verify(hash, 'пароль-Ёж-2026')).resolves.toBe(true);
    await expect(hasher.verify(hash, 'пароль-еж-2026')).resolves.toBe(false);
  });

  it.each(['', 'not-a-hash', '$argon2id$v=19$m=1$broken'])(
    'returns false instead of throwing for the unparsable hash %j',
    async (storedHash) => {
      await expect(hasher.verify(storedHash, PASSWORD)).resolves.toBe(false);
    },
  );

  it('verifies against the dummy hash of the login handler and finds no match', async () => {
    await expect(hasher.verify(DUMMY_PASSWORD_HASH, PASSWORD)).resolves.toBe(false);
  });

  it('declares the dummy hash with the parameters of the production hasher', () => {
    expect(DUMMY_PASSWORD_HASH).toContain(
      `$argon2id$v=19$m=${String(ARGON2_MEMORY_COST_KIB)},t=${String(ARGON2_TIME_COST)},p=${String(ARGON2_PARALLELISM)}$`,
    );
  });
});
