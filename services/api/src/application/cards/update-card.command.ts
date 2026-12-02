import type { ICommand } from '@nestjs/cqrs';
import type { UpdateCardRequest } from '@omniboard/contracts';

export class UpdateCardCommand implements ICommand {
  constructor(
    readonly boardId: string,
    readonly cardId: string,
    readonly request: UpdateCardRequest,
    /**
     * The acting user, written to card history; `null` only for callers without a principal (seeds,
     * tests).
     */
    readonly actorId: string | null = null,
  ) {}
}
