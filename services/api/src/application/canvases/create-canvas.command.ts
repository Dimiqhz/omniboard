import type { ICommand } from '@nestjs/cqrs';
import type { CreateCanvasRequest } from '@omniboard/contracts';

export class CreateCanvasCommand implements ICommand {
  constructor(
    readonly projectId: string,
    readonly request: CreateCanvasRequest,
  ) {}
}
