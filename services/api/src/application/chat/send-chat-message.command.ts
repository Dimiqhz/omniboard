import type { ICommand } from '@nestjs/cqrs';
import type { SendChatMessageRequest } from '@omniboard/contracts';

export class SendChatMessageCommand implements ICommand {
  constructor(
    readonly principalId: string,
    readonly channelId: string,
    readonly request: SendChatMessageRequest,
  ) {}
}
