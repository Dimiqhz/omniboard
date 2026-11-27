import type { ICommand } from '@nestjs/cqrs';
import type { MoveCardRequest } from '@omniboard/contracts';

export class MoveCardCommand implements ICommand {
  constructor(
    readonly boardId: string,
    readonly cardId: string,
    readonly request: MoveCardRequest,
  ) {}
}
