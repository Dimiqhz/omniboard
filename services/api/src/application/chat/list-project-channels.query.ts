import type { IQuery } from '@nestjs/cqrs';

export class ListProjectChannelsQuery implements IQuery {
  constructor(
    readonly principalId: string,
    readonly projectId: string,
  ) {}
}
