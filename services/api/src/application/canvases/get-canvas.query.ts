import type { IQuery } from '@nestjs/cqrs';

export class GetCanvasQuery implements IQuery {
  constructor(readonly canvasId: string) {}
}
