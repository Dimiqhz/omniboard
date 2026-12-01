import type { IQuery } from '@nestjs/cqrs';
import type { ChatHistoryQuery } from '@omniboard/contracts';

export class GetChatHistoryQuery implements IQuery {
  constructor(
    readonly channelId: string,
    readonly page: ChatHistoryQuery,
  ) {}
}
