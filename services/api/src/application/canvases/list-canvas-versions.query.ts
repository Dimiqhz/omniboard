import type { IQuery } from '@nestjs/cqrs';

export class ListCanvasVersionsQuery implements IQuery {
  constructor(
    readonly canvasId: string,
    readonly cursor?: string,
    readonly limit?: number,
  ) {}
}
