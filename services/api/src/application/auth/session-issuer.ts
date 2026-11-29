import { Inject, Injectable } from '@nestjs/common';
import type { CurrentUser, SessionResponse } from '@omniboard/contracts';
import {
  formatRefreshToken,
  generateRefreshSecret,
  hashRefreshSecret,
} from '../../domain/identity/refresh-token.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { ACCESS_TOKEN_ISSUER, type AccessTokenIssuer } from './access-token-issuer.port.js';
import type { OpenedSession } from './auth-session.js';
import { REFRESH_SESSION_STORE, type RefreshSessionStore } from './refresh-session-store.port.js';
import { ACCESS_TOKEN_TTL_SECONDS } from './session-lifetimes.js';

/** Issues the tokens of a session; shared by login, registration and refresh. */
@Injectable()
export class SessionIssuer {
  constructor(
    @Inject(ACCESS_TOKEN_ISSUER) private readonly accessTokens: AccessTokenIssuer,
    @Inject(REFRESH_SESSION_STORE) private readonly refreshSessions: RefreshSessionStore,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Starts a new refresh family for the user and returns both tokens. */
  async open(user: CurrentUser): Promise<OpenedSession> {
    const familyId = this.ids.next();
    const secret = generateRefreshSecret();
    await this.refreshSessions.start({
      familyId,
      userId: user.id,
      secretHash: hashRefreshSecret(secret),
      now: this.clock.now(),
    });
    return {
      session: await this.issueAccess(user),
      refreshToken: formatRefreshToken({ familyId, secret }),
    };
  }

  /** Returns a fresh access token wrapped in its response body. */
  async issueAccess(user: CurrentUser): Promise<SessionResponse> {
    const accessToken = await this.accessTokens.issue({
      userId: user.id,
      issuedAt: this.clock.now(),
      ttlSeconds: ACCESS_TOKEN_TTL_SECONDS,
    });
    return { accessToken, expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS, user };
  }
}
