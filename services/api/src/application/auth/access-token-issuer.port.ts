export interface AccessTokenIssueInput {
  readonly userId: string;
  readonly issuedAt: Date;
  /** The token expires at `issuedAt + ttlSeconds`. */
  readonly ttlSeconds: number;
}

export interface AccessTokenIssuer {
  issue(input: AccessTokenIssueInput): Promise<string>;
}

export const ACCESS_TOKEN_ISSUER = Symbol('ACCESS_TOKEN_ISSUER');
