import type { ICommand } from '@nestjs/cqrs';

export class RestoreCanvasVersionCommand implements ICommand {
  constructor(
    readonly canvasId: string,
    readonly versionId: string,
    readonly actorId: string,
  ) {}
}
