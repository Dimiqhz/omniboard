import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import type { ChannelSummary } from '@omniboard/contracts';
import { PROJECT_CHANNELS_MAX } from '../../domain/chat/chat-limits.js';
import { normalizeChannelName } from '../../domain/chat/normalize-channel-name.js';
import { LimitExceededError } from '../../domain/errors/limit-exceeded.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { CHAT_DIRECTORY, type ChatDirectory } from './chat-directory.port.js';
import { CHAT_STORE, type ChatStore } from './chat-store.port.js';
import { CreateChannelCommand } from './create-channel.command.js';

/**
 * The route guard checks `chat:create` on the project; the organization is taken from the project,
 * never from the request.
 */
@CommandHandler(CreateChannelCommand)
export class CreateChannelHandler implements ICommandHandler<CreateChannelCommand, ChannelSummary> {
  constructor(
    @Inject(CHAT_STORE) private readonly store: ChatStore,
    @Inject(CHAT_DIRECTORY) private readonly directory: ChatDirectory,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
  ) {}

  async execute(command: CreateChannelCommand): Promise<ChannelSummary> {
    const { projectId, request } = command;
    const organizationId = await this.directory.findProjectOrganizationId(projectId);
    if (organizationId === null) throw new NotFoundError('Project does not exist.');
    const name = normalizeChannelName(request.name);
    if ((await this.store.countProjectChannels(projectId)) >= PROJECT_CHANNELS_MAX) {
      throw new LimitExceededError('The project has the largest number of channels.');
    }
    const channel = await this.store.insertProjectChannel({
      id: this.ids.next(),
      organizationId,
      projectId,
      name,
    });
    return {
      id: channel.id,
      kind: 'project',
      projectId,
      name,
      peerUserId: null,
      lastSeq: 0,
      unread: 0,
      mentionCount: 0,
    };
  }
}
