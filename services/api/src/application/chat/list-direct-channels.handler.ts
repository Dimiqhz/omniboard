import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { ChannelListResponse } from '@omniboard/contracts';
import { CHAT_STORE, type ChatStore } from './chat-store.port.js';
import { ListDirectChannelsQuery } from './list-direct-channels.query.js';

/** Lists only the channels the caller is a member of, selected by the caller's own id. */
@QueryHandler(ListDirectChannelsQuery)
export class ListDirectChannelsHandler implements IQueryHandler<
  ListDirectChannelsQuery,
  ChannelListResponse
> {
  constructor(@Inject(CHAT_STORE) private readonly store: ChatStore) {}

  async execute(query: ListDirectChannelsQuery): Promise<ChannelListResponse> {
    return { items: [...(await this.store.summarizeDirectChannels(query.principalId))] };
  }
}
