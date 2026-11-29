import type { AccessTokenIssueInput, AccessTokenIssuer } from '../auth/access-token-issuer.port.js';

/** Issues `access:<userId>:<epoch seconds of issuedAt>` and keeps the inputs it was given. */
export class FakeAccessTokenIssuer implements AccessTokenIssuer {
  readonly issued: AccessTokenIssueInput[] = [];

  issue(input: AccessTokenIssueInput): Promise<string> {
    this.issued.push(input);
    return Promise.resolve(`access:${input.userId}:${String(input.issuedAt.getTime() / 1000)}`);
  }
}
