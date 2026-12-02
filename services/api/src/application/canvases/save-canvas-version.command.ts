import type { ICommand } from '@nestjs/cqrs';
import type { SaveCanvasVersionRequest } from '@omniboard/contracts';

export class SaveCanvasVersionCommand implements ICommand {
  constructor(
    readonly canvasId: string,
    readonly request: SaveCanvasVersionRequest,
    readonly actorId: string,
  ) {}
}
