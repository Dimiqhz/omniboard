import type { IQuery } from '@nestjs/cqrs';

export class ListDirectChannelsQuery implements IQuery {
  constructor(readonly principalId: string) {}
}
