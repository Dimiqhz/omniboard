import type { ICommand } from '@nestjs/cqrs';
import type { CreateCardRequest } from '@omniboard/contracts';

export class CreateCardCommand implements ICommand {
  constructor(
    readonly boardId: string,
    readonly request: CreateCardRequest,
    /**
     * The acting user, written to card history; `null` only for callers without a principal (seeds,
     * tests).
     */
    readonly actorId: string | null = null,
  ) {}
}
