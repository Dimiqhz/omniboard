import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { LogoutAllCommand } from './logout-all.command.js';
import { REFRESH_SESSION_STORE, type RefreshSessionStore } from './refresh-session-store.port.js';

/**
 * Signs the user out on every device. Already issued access tokens stay valid until they expire (15
 * minutes).
 */
@CommandHandler(LogoutAllCommand)
export class LogoutAllHandler implements ICommandHandler<LogoutAllCommand, void> {
  constructor(
    @Inject(REFRESH_SESSION_STORE) private readonly refreshSessions: RefreshSessionStore,
  ) {}

  async execute(command: LogoutAllCommand): Promise<void> {
    await this.refreshSessions.revokeAllForUser(command.userId);
  }
}
