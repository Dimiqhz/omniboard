import type { ICommand } from '@nestjs/cqrs';
import type { MoveCardRequest } from '@omniboard/contracts';

export class MoveCardCommand implements ICommand {
  constructor(
    readonly boardId: string,
    readonly cardId: string,
    readonly request: MoveCardRequest,
    /**
     * The acting user, written to card history; `null` only for callers without a principal (seeds,
     * tests).
     */
    readonly actorId: string | null = null,
  ) {}
}
