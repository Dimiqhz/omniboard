import type { IQuery } from '@nestjs/cqrs';

export class ListMyProjectsQuery implements IQuery {
  constructor(readonly principalId: string) {}
}
