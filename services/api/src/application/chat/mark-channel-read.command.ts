import type { ICommand } from '@nestjs/cqrs';

export class MarkChannelReadCommand implements ICommand {
  constructor(
    readonly principalId: string,
    readonly channelId: string,
    readonly seq: number,
  ) {}
}
