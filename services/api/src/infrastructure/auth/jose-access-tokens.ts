import { jwtVerify, SignJWT } from 'jose';
import type {
  AccessTokenIssuer,
  AccessTokenIssueInput,
} from '../../application/auth/access-token-issuer.port.js';
import type {
  AccessTokenClaims,
  AccessTokenVerifier,
} from '../../application/auth/access-token-verifier.port.js';
import type { Clock } from '../../application/clock.port.js';

const ACCESS_TOKEN_ALGORITHM = 'HS256';
const ACCESS_TOKEN_MAX_LENGTH = 1024;
const MILLISECONDS_PER_SECOND = 1000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface JoseAccessTokenOptions {
  /** HMAC key material, at least 32 characters (checked by the config). */
  readonly secret: string;
  /** Used as both `iss` and `aud`: the API is the only issuer and the only audience. */
  readonly origin: string;
}

/** Access JWT (HS256) with `sub` = user id; verification pins algorithm, issuer and audience. */
export class JoseAccessTokens implements AccessTokenIssuer, AccessTokenVerifier {
  private readonly key: Uint8Array;

  constructor(
    private readonly options: JoseAccessTokenOptions,
    private readonly clock: Clock,
  ) {
    this.key = new TextEncoder().encode(options.secret);
  }

  issue(input: AccessTokenIssueInput): Promise<string> {
    const issuedAtSeconds = Math.floor(input.issuedAt.getTime() / MILLISECONDS_PER_SECOND);
    return new SignJWT({})
      .setProtectedHeader({ alg: ACCESS_TOKEN_ALGORITHM })
      .setSubject(input.userId)
      .setIssuer(this.options.origin)
      .setAudience(this.options.origin)
      .setIssuedAt(issuedAtSeconds)
      .setExpirationTime(issuedAtSeconds + input.ttlSeconds)
      .sign(this.key);
  }

  async verify(token: string): Promise<AccessTokenClaims | null> {
    if (token.length > ACCESS_TOKEN_MAX_LENGTH) return null;
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: [ACCESS_TOKEN_ALGORITHM],
        issuer: this.options.origin,
        audience: this.options.origin,
        clockTolerance: 0,
        currentDate: this.clock.now(),
        requiredClaims: ['sub', 'exp', 'iat'],
      });
      const { sub, exp } = payload;
      if (sub === undefined || exp === undefined || !UUID_PATTERN.test(sub)) return null;
      return { userId: sub, expiresAt: new Date(exp * MILLISECONDS_PER_SECOND) };
    } catch {
      return null;
    }
  }
}
