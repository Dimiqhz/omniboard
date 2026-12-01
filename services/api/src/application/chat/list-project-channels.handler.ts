import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { ChannelListResponse } from '@omniboard/contracts';
import { CHAT_STORE, type ChatStore } from './chat-store.port.js';
import { ListProjectChannelsQuery } from './list-project-channels.query.js';

/**
 * The route guard checks `chat:view`; the list, including unread counts, is specific to the caller.
 */
@QueryHandler(ListProjectChannelsQuery)
export class ListProjectChannelsHandler implements IQueryHandler<
  ListProjectChannelsQuery,
  ChannelListResponse
> {
  constructor(@Inject(CHAT_STORE) private readonly store: ChatStore) {}

  async execute(query: ListProjectChannelsQuery): Promise<ChannelListResponse> {
    const items = await this.store.summarizeProjectChannels(query.projectId, query.principalId);
    return { items: [...items] };
  }
}
