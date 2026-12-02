import type { IQuery } from '@nestjs/cqrs';

export class ListCanvasesQuery implements IQuery {
  constructor(
    readonly projectId: string,
    readonly cursor?: string,
    readonly limit?: number,
  ) {}
}
