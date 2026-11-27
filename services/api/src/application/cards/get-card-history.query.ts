import type { IQuery } from '@nestjs/cqrs';

export class GetCardHistoryQuery implements IQuery {
  constructor(
    readonly boardId: string,
    readonly cardId: string,
    readonly cursor?: string,
    readonly limit?: number,
  ) {}
}
