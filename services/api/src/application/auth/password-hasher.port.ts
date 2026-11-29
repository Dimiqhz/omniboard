export interface PasswordHasher {
  /** Returns a self-describing hash of the password (algorithm, parameters and salt included). */
  hash(password: string): Promise<string>;

  /** Returns `false`, without throwing, for a wrong password or an unparsable hash. */
  verify(hash: string, password: string): Promise<boolean>;
}

export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER');
