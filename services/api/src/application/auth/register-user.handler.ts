import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { createNewAccount } from '../../domain/identity/new-account.js';
import { assertPasswordAcceptable } from '../../domain/identity/password-policy.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import type { OpenedSession } from './auth-session.js';
import { PASSWORD_HASHER, type PasswordHasher } from './password-hasher.port.js';
import { RegisterUserCommand } from './register-user.command.js';
import { SessionIssuer } from './session-issuer.js';
import {
  USER_ACCOUNT_REPOSITORY,
  type UserAccountRepository,
} from './user-account-repository.port.js';

/** Creates an organization with its first user as owner and signs that user in. */
@CommandHandler(RegisterUserCommand)
export class RegisterUserHandler implements ICommandHandler<RegisterUserCommand, OpenedSession> {
  constructor(
    @Inject(USER_ACCOUNT_REPOSITORY) private readonly accounts: UserAccountRepository,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(SessionIssuer) private readonly sessions: SessionIssuer,
  ) {}

  async execute(command: RegisterUserCommand): Promise<OpenedSession> {
    assertPasswordAcceptable(command.password);
    const passwordHash = await this.passwordHasher.hash(command.password);
    const account = createNewAccount({
      userId: this.ids.next(),
      organizationId: this.ids.next(),
      slugEntropy: this.ids.next(),
      email: command.email,
      displayName: command.displayName,
      organizationName: command.organizationName,
      hasConsent: command.hasConsent,
      passwordHash,
      now: this.clock.now(),
    });
    await this.accounts.createWithOrganization(account);
    const { id, email, displayName } = account.user;
    return this.sessions.open({ id, email, displayName });
  }
}
