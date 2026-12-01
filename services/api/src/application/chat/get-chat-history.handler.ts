import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { ChatMessagesPage } from '@omniboard/contracts';
import { toChatMessageDto } from './chat-message-dto.js';
import { CHAT_STORE, type ChatStore, type HistoryWindow } from './chat-store.port.js';
import { GetChatHistoryQuery } from './get-chat-history.query.js';

function windowOf({ before, after }: GetChatHistoryQuery['page']): HistoryWindow {
  if (before !== undefined) return { kind: 'before', seq: before };
  if (after !== undefined) return { kind: 'after', seq: after };
  return { kind: 'latest' };
}

/**
 * The route guard checks `chat:view` on the channel (for a direct channel, that the caller is one
 * of the pair).
 */
@QueryHandler(GetChatHistoryQuery)
export class GetChatHistoryHandler implements IQueryHandler<GetChatHistoryQuery, ChatMessagesPage> {
  constructor(@Inject(CHAT_STORE) private readonly store: ChatStore) {}

  async execute(query: GetChatHistoryQuery): Promise<ChatMessagesPage> {
    const page = await this.store.readHistory(
      query.channelId,
      windowOf(query.page),
      query.page.limit,
    );
    return { items: page.items.map(toChatMessageDto), hasMore: page.hasMore };
  }
}
