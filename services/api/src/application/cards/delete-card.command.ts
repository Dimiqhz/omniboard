import type { ICommand } from '@nestjs/cqrs';

export class DeleteCardCommand implements ICommand {
  constructor(
    readonly boardId: string,
    readonly cardId: string,
  ) {}
}
