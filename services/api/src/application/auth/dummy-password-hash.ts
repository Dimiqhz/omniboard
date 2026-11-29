/**
 * Verified when a login names no account or one without a password, so those cases also cost one
 * hash verification. An argon2id hash of arbitrary bytes that no password matches; its parameters
 * (m=19456 KiB, t=2, p=1) must stay in step with the production hasher.
 */
export const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$ztnyXzfHmMhq5bDY8o2lfQ$f7v5WkT3+1FIC0vcljFul7BdGwYd4SE+x6i79R0d4YE';
