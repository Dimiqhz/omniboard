import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import type { MarkChannelReadResponse } from '@omniboard/contracts';
import { assertReadPositionExists } from '../../domain/chat/assert-read-position.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CHAT_STORE, type ChatStore } from './chat-store.port.js';
import { MarkChannelReadCommand } from './mark-channel-read.command.js';

/** The caller's read position only moves forward and never past the newest message. */
@CommandHandler(MarkChannelReadCommand)
export class MarkChannelReadHandler implements ICommandHandler<
  MarkChannelReadCommand,
  MarkChannelReadResponse
> {
  constructor(@Inject(CHAT_STORE) private readonly store: ChatStore) {}

  async execute(command: MarkChannelReadCommand): Promise<MarkChannelReadResponse> {
    const { principalId, channelId, seq } = command;
    const channel = await this.store.findChannel(channelId);
    if (channel === null) throw new NotFoundError('Channel does not exist.');
    assertReadPositionExists(seq, channel.lastSeq);
    const lastReadSeq = await this.store.advanceReadPosition(channelId, principalId, seq);
    return { channelId, lastReadSeq };
  }
}
