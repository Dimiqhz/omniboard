export interface AccessTokenClaims {
  readonly userId: string;
  readonly expiresAt: Date;
}

export interface AccessTokenVerifier {
  /** Returns the claims of a genuine, unexpired token, and `null` for anything else. */
  verify(token: string): Promise<AccessTokenClaims | null>;
}

export const ACCESS_TOKEN_VERIFIER = Symbol('ACCESS_TOKEN_VERIFIER');
