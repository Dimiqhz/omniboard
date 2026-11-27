import type { ICommand } from '@nestjs/cqrs';

export class RenameBoardCommand implements ICommand {
  constructor(
    readonly boardId: string,
    readonly name: string,
  ) {}
}
