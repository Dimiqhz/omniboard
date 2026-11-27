import type { ICommand } from '@nestjs/cqrs';

export class DeleteColumnCommand implements ICommand {
  constructor(
    readonly boardId: string,
    readonly columnId: string,
  ) {}
}
