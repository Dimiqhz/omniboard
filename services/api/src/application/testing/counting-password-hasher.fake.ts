import type { PasswordHasher } from '../auth/password-hasher.port.js';

export const FAKE_HASH_PREFIX = 'fake-hash:';

/** Fake hasher: `hash` only prefixes the password. Counts and records every `verify` call. */
export class CountingPasswordHasher implements PasswordHasher {
  readonly verifiedHashes: string[] = [];
  hashCalls = 0;

  hash(password: string): Promise<string> {
    this.hashCalls += 1;
    return Promise.resolve(`${FAKE_HASH_PREFIX}${password}`);
  }

  verify(hash: string, password: string): Promise<boolean> {
    this.verifiedHashes.push(hash);
    return Promise.resolve(hash === `${FAKE_HASH_PREFIX}${password}`);
  }

  get verifyCalls(): number {
    return this.verifiedHashes.length;
  }
}
