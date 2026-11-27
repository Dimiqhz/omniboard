import type { ICommand } from '@nestjs/cqrs';

export class CreateBoardCommand implements ICommand {
  constructor(
    readonly projectId: string,
    readonly name: string,
  ) {}
}
