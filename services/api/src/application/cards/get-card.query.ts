import type { IQuery } from '@nestjs/cqrs';

export class GetCardQuery implements IQuery {
  constructor(
    readonly boardId: string,
    readonly cardId: string,
  ) {}
}
