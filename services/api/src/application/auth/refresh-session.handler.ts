import { Inject, Logger } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';
import { RefreshReuseDetectedError } from '../../domain/errors/refresh-reuse-detected.error.js';
import {
  formatRefreshToken,
  generateRefreshSecret,
  hashRefreshSecret,
  parseRefreshToken,
} from '../../domain/identity/refresh-token.js';
import { CLOCK, type Clock } from '../clock.port.js';
import type { RefreshedSession } from './auth-session.js';
import { RefreshSessionCommand } from './refresh-session.command.js';
import { REFRESH_SESSION_STORE, type RefreshSessionStore } from './refresh-session-store.port.js';
import { SessionIssuer } from './session-issuer.js';
import {
  USER_ACCOUNT_REPOSITORY,
  type UserAccountRepository,
} from './user-account-repository.port.js';

@CommandHandler(RefreshSessionCommand)
export class RefreshSessionHandler implements ICommandHandler<
  RefreshSessionCommand,
  RefreshedSession
> {
  private readonly logger = new Logger(RefreshSessionHandler.name);

  constructor(
    @Inject(REFRESH_SESSION_STORE) private readonly refreshSessions: RefreshSessionStore,
    @Inject(USER_ACCOUNT_REPOSITORY) private readonly accounts: UserAccountRepository,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(SessionIssuer) private readonly sessions: SessionIssuer,
  ) {}

  async execute(command: RefreshSessionCommand): Promise<RefreshedSession> {
    const presented = parseRefreshToken(command.refreshToken);
    if (presented === null) {
      throw new InvalidSessionError('Refresh token is malformed.');
    }
    const newSecret = generateRefreshSecret();
    const rotation = await this.refreshSessions.rotate(
      presented.familyId,
      hashRefreshSecret(presented.secret),
      hashRefreshSecret(newSecret),
      this.clock.now(),
    );

    if (rotation.outcome === 'reuse') {
      this.logger.warn({ event: 'refresh_reuse_detected', familyId: presented.familyId });
      throw new RefreshReuseDetectedError('Refresh token was already used.');
    }
    if (rotation.outcome === 'missing') {
      throw new InvalidSessionError('Refresh session does not exist or has expired.');
    }

    const user = await this.accounts.findById(rotation.userId);
    if (user === null) {
      await this.refreshSessions.revokeFamily(presented.familyId);
      throw new InvalidSessionError('Refresh session belongs to a deleted user.');
    }
    const session = await this.sessions.issueAccess(user);
    const refreshToken =
      rotation.outcome === 'rotated'
        ? formatRefreshToken({ familyId: presented.familyId, secret: newSecret })
        : null;
    return { session, refreshToken };
  }
}
