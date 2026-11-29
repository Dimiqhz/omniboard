import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { parseRefreshToken } from '../../domain/identity/refresh-token.js';
import { LogoutCommand } from './logout.command.js';
import { REFRESH_SESSION_STORE, type RefreshSessionStore } from './refresh-session-store.port.js';

/** Revokes the family of the presented token; does nothing without a usable token. */
@CommandHandler(LogoutCommand)
export class LogoutHandler implements ICommandHandler<LogoutCommand, void> {
  constructor(
    @Inject(REFRESH_SESSION_STORE) private readonly refreshSessions: RefreshSessionStore,
  ) {}

  async execute(command: LogoutCommand): Promise<void> {
    const presented =
      command.refreshToken === undefined ? null : parseRefreshToken(command.refreshToken);
    if (presented !== null) {
      await this.refreshSessions.revokeFamily(presented.familyId);
    }
  }
}
