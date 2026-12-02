import type { IQuery } from '@nestjs/cqrs';

export class ListPipelinesQuery implements IQuery {
  constructor(readonly projectId: string) {}
}
