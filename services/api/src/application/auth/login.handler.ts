import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { InvalidCredentialsError } from '../../domain/errors/invalid-credentials.error.js';
import { RateLimitedError } from '../../domain/errors/rate-limited.error.js';
import { normalizeEmail } from '../../domain/identity/email-address.js';
import { sha256Hex } from '../../domain/identity/sha256.js';
import { CLOCK, type Clock } from '../clock.port.js';
import type { OpenedSession } from './auth-session.js';
import { DUMMY_PASSWORD_HASH } from './dummy-password-hash.js';
import { LoginCommand } from './login.command.js';
import {
  LOGIN_JOURNAL,
  LOGIN_USER_AGENT_MAX_LENGTH,
  type LoginJournal,
  type LoginOutcome,
} from './login-journal.port.js';
import { LOGIN_RATE_LIMITS, type LoginRateLimits } from './login-rate-limits.port.js';
import { PASSWORD_HASHER, type PasswordHasher } from './password-hasher.port.js';
import { RATE_LIMITER, type RateLimiter } from './rate-limiter.port.js';
import { SessionIssuer } from './session-issuer.js';
import {
  USER_ACCOUNT_REPOSITORY,
  type UserAccountRepository,
} from './user-account-repository.port.js';

@CommandHandler(LoginCommand)
export class LoginHandler implements ICommandHandler<LoginCommand, OpenedSession> {
  constructor(
    @Inject(USER_ACCOUNT_REPOSITORY) private readonly accounts: UserAccountRepository,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
    @Inject(RATE_LIMITER) private readonly rateLimiter: RateLimiter,
    @Inject(LOGIN_RATE_LIMITS) private readonly limits: LoginRateLimits,
    @Inject(LOGIN_JOURNAL) private readonly journal: LoginJournal,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(SessionIssuer) private readonly sessions: SessionIssuer,
  ) {}

  async execute(command: LoginCommand): Promise<OpenedSession> {
    const email = normalizeEmail(command.email);
    const retryAfterSeconds = await this.checkLimits(command.ip, email);
    if (retryAfterSeconds !== null) {
      await this.record(command, null, 'rate_limited');
      throw new RateLimitedError('Too many login attempts.', retryAfterSeconds);
    }

    const credentials = await this.accounts.findCredentialsByEmail(email);
    const isPasswordValid = await this.passwordHasher.verify(
      credentials?.passwordHash ?? DUMMY_PASSWORD_HASH,
      command.password,
    );
    if (credentials === null || credentials.passwordHash === null || !isPasswordValid) {
      await this.record(command, credentials?.id ?? null, 'invalid_credentials');
      throw new InvalidCredentialsError('Email or password is wrong.');
    }

    await this.record(command, credentials.id, 'success');
    const { id, email: storedEmail, displayName } = credentials;
    return this.sessions.open({ id, email: storedEmail, displayName });
  }

  /** Counts the attempt against both keys; returns the wait in seconds if either is exhausted. */
  private async checkLimits(ip: string, email: string): Promise<number | null> {
    const { perIp, perEmail, windowSeconds } = this.limits;
    const byIp = await this.rateLimiter.consume(`login:ip:${ip}`, perIp, windowSeconds);
    if (!byIp.isAllowed) return byIp.retryAfterSeconds;
    const byEmail = await this.rateLimiter.consume(
      `login:email:${sha256Hex(email)}`,
      perEmail,
      windowSeconds,
    );
    return byEmail.isAllowed ? null : byEmail.retryAfterSeconds;
  }

  private async record(
    command: LoginCommand,
    userId: string | null,
    outcome: LoginOutcome,
  ): Promise<void> {
    await this.journal.record({
      userId,
      outcome,
      ip: command.ip,
      userAgent: command.userAgent.slice(0, LOGIN_USER_AGENT_MAX_LENGTH),
      occurredAt: this.clock.now(),
    });
  }
}
