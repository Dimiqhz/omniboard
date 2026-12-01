import type { ICommand } from '@nestjs/cqrs';

export class OpenDirectChannelCommand implements ICommand {
  constructor(
    readonly principalId: string,
    readonly peerId: string,
  ) {}
}
