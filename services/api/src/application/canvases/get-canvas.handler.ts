import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { CanvasView } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CANVAS_READ_MODEL, type CanvasReadModel } from '../canvas-read-model.port.js';
import { GetCanvasQuery } from './get-canvas.query.js';

@QueryHandler(GetCanvasQuery)
export class GetCanvasHandler implements IQueryHandler<GetCanvasQuery, CanvasView> {
  constructor(@Inject(CANVAS_READ_MODEL) private readonly readModel: CanvasReadModel) {}

  async execute(query: GetCanvasQuery): Promise<CanvasView> {
    const view = await this.readModel.getCanvas(query.canvasId);
    if (view === null) throw new NotFoundError('Canvas does not exist.');
    return view;
  }
}
