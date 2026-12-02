import { Inject, Logger } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import type { ChatMessage as ChatMessageDto } from '@omniboard/contracts';
import type { ChatChannel } from '../../domain/chat/chat-channel.js';
import { ChatMessageSent } from '../../domain/chat/chat-message-sent.event.js';
import { createChatMessageDraft } from '../../domain/chat/chat-message-draft.js';
import { InvalidChatPayloadError } from '../../domain/errors/invalid-chat-payload.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { RateLimitedError } from '../../domain/errors/rate-limited.error.js';
import { RATE_LIMITER, type RateLimiter } from '../auth/rate-limiter.port.js';
import { AuthorizeAction } from '../authorization/authorize-action.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { CHAT_DIRECTORY, type ChatDirectory } from './chat-directory.port.js';
import { toChatMessageDto } from './chat-message-dto.js';
import {
  CHAT_SEND_LIMIT,
  CHAT_SEND_LIMIT_KEY_PREFIX,
  CHAT_SEND_WINDOW_SECONDS,
} from './chat-send-limit.js';
import { CHAT_STORE, type ChatStore } from './chat-store.port.js';
import { SendChatMessageCommand } from './send-chat-message.command.js';

/**
 * Posts a message after the rate limit and `chat:update` checks; a repeated `clientMessageId` from
 * the same author returns the stored message without announcing it again. Any invalid mention or
 * card id means nothing is stored.
 */
@CommandHandler(SendChatMessageCommand)
export class SendChatMessageHandler implements ICommandHandler<
  SendChatMessageCommand,
  ChatMessageDto
> {
  private readonly logger = new Logger(SendChatMessageHandler.name);

  constructor(
    @Inject(CHAT_STORE) private readonly store: ChatStore,
    @Inject(CHAT_DIRECTORY) private readonly directory: ChatDirectory,
    @Inject(RATE_LIMITER) private readonly rateLimiter: RateLimiter,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventBus) private readonly eventBus: IEventBus,
    private readonly authorize: AuthorizeAction,
  ) {}

  async execute(command: SendChatMessageCommand): Promise<ChatMessageDto> {
    const { principalId, channelId, request } = command;
    await this.enforceRateLimit(principalId);
    await this.authorize.execute(principalId, { kind: 'channel', id: channelId }, 'chat:update');
    const channel = await this.store.findChannel(channelId);
    if (channel === null) throw new NotFoundError('Channel does not exist.');

    const stored = await this.store.findMessageByClientId(principalId, request.clientMessageId);
    if (stored !== null) return this.resent(stored.channelId, channelId, toChatMessageDto(stored));

    const draft = createChatMessageDraft({
      channelId,
      authorId: principalId,
      clientMessageId: request.clientMessageId,
      body: request.body,
      mentions: request.mentions,
      cardIds: request.cardIds,
    });
    await this.assertReferencesBelong(channel, draft.mentions, draft.cardIds);
    const appended = await this.store.appendMessage({
      ...draft,
      id: this.ids.next(),
      createdAt: this.clock.now(),
    });
    if (appended.isNew) {
      const memberIds = await this.directory.listChannelMemberIds(channel);
      const recipientIds = memberIds.filter((memberId) => memberId !== principalId);
      this.eventBus.publish(new ChatMessageSent(appended.message, recipientIds));
    }
    return toChatMessageDto(appended.message);
  }

  /**
   * Returns the stored message, unless the id was used for another channel, which is a client
   * error.
   */
  private resent(
    storedChannelId: string,
    channelId: string,
    message: ChatMessageDto,
  ): ChatMessageDto {
    if (storedChannelId !== channelId) {
      throw new InvalidChatPayloadError('The message id was used in another channel.');
    }
    return message;
  }

  private async enforceRateLimit(principalId: string): Promise<void> {
    try {
      const decision = await this.rateLimiter.consume(
        `${CHAT_SEND_LIMIT_KEY_PREFIX}:${principalId}`,
        CHAT_SEND_LIMIT,
        CHAT_SEND_WINDOW_SECONDS,
      );
      if (!decision.isAllowed) {
        throw new RateLimitedError('Too many messages.', decision.retryAfterSeconds);
      }
    } catch (error) {
      if (error instanceof RateLimitedError) throw error;
      this.logger.warn({
        event: 'chat_rate_limiter_unavailable',
        errorClass: error instanceof Error ? error.constructor.name : typeof error,
      });
    }
  }

  private async assertReferencesBelong(
    channel: ChatChannel,
    mentions: readonly string[],
    cardIds: readonly string[],
  ): Promise<void> {
    const [members, cards] = await Promise.all([
      mentions.length === 0 ? [] : this.directory.filterChannelMembers(channel, mentions),
      cardIds.length === 0 ? [] : this.directory.filterLinkableCards(channel, cardIds),
    ]);
    if (members.length !== mentions.length) {
      throw new InvalidChatPayloadError('A mentioned person does not belong to the channel.');
    }
    if (cards.length !== cardIds.length) {
      throw new InvalidChatPayloadError('A linked card does not belong to the channel.');
    }
  }
}
