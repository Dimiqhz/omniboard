import type { ICommand } from '@nestjs/cqrs';
import type { CanvasOperation } from '@omniboard/contracts';

/** `actorId` comes from the authenticated principal, never from the operation payload. */
export class ApplyCanvasOperationCommand implements ICommand {
  constructor(
    readonly canvasId: string,
    readonly operation: CanvasOperation,
    readonly actorId: string,
  ) {}
}
