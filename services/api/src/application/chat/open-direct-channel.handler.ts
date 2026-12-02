import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { type ChannelSummary, hasPermission } from '@omniboard/contracts';
import { directChannelKey } from '../../domain/chat/direct-channel-key.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { CHAT_DIRECTORY, type ChatDirectory } from './chat-directory.port.js';
import { CHAT_STORE, type ChatStore } from './chat-store.port.js';
import { OpenDirectChannelCommand } from './open-direct-channel.command.js';

/**
 * Both people must share an organization and the caller needs `chat:update` in it; a non-colleague
 * and a nonexistent user both yield 404 to prevent account enumeration. Opening the same pair again
 * returns the same channel.
 */
@CommandHandler(OpenDirectChannelCommand)
export class OpenDirectChannelHandler implements ICommandHandler<
  OpenDirectChannelCommand,
  ChannelSummary
> {
  constructor(
    @Inject(CHAT_STORE) private readonly store: ChatStore,
    @Inject(CHAT_DIRECTORY) private readonly directory: ChatDirectory,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
  ) {}

  async execute(command: OpenDirectChannelCommand): Promise<ChannelSummary> {
    const { principalId, peerId } = command;
    const directKey = directChannelKey(principalId, peerId);
    const shared = await this.directory.findSharedOrganization(principalId, peerId);
    if (shared === null) throw new NotFoundError('The person does not exist.');
    if (!hasPermission(shared.role, 'chat:update')) {
      throw new ForbiddenError('Action is not permitted.');
    }
    const channel = await this.store.openDirectChannel({
      id: this.ids.next(),
      organizationId: shared.organizationId,
      directKey,
      memberIds: [principalId, peerId],
    });
    const summary = await this.store.summarizeChannel(channel.id, principalId);
    if (summary === null) throw new NotFoundError('The channel does not exist.');
    return summary;
  }
}
