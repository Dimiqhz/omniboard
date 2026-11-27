import type { ICommand } from '@nestjs/cqrs';
import type { UpdateCardRequest } from '@omniboard/contracts';

export class UpdateCardCommand implements ICommand {
  constructor(
    readonly boardId: string,
    readonly cardId: string,
    readonly request: UpdateCardRequest,
  ) {}
}
