import type { IQuery } from '@nestjs/cqrs';

export class GetBoardQuery implements IQuery {
  constructor(readonly boardId: string) {}
}
