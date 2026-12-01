import type { ICommand } from '@nestjs/cqrs';
import type { CreateChannelRequest } from '@omniboard/contracts';

export class CreateChannelCommand implements ICommand {
  constructor(
    readonly projectId: string,
    readonly request: CreateChannelRequest,
  ) {}
}
