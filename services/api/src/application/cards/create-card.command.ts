import type { ICommand } from '@nestjs/cqrs';
import type { CreateCardRequest } from '@omniboard/contracts';

export class CreateCardCommand implements ICommand {
  constructor(
    readonly boardId: string,
    readonly request: CreateCardRequest,
  ) {}
}
