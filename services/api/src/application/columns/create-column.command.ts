import type { ICommand } from '@nestjs/cqrs';

export class CreateColumnCommand implements ICommand {
  constructor(
    readonly boardId: string,
    readonly name: string,
    readonly wipLimit: number | null,
    readonly afterColumnId?: string,
  ) {}
}
