import type { ICommand } from '@nestjs/cqrs';

export class DeleteBoardCommand implements ICommand {
  constructor(readonly boardId: string) {}
}
