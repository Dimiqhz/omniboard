import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { CanvasVersionsPage } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CANVAS_READ_MODEL, type CanvasReadModel } from '../canvas-read-model.port.js';
import { boundedPageLimit } from './canvas-page-limit.js';
import { ListCanvasVersionsQuery } from './list-canvas-versions.query.js';

@QueryHandler(ListCanvasVersionsQuery)
export class ListCanvasVersionsHandler implements IQueryHandler<
  ListCanvasVersionsQuery,
  CanvasVersionsPage
> {
  constructor(@Inject(CANVAS_READ_MODEL) private readonly readModel: CanvasReadModel) {}

  async execute(query: ListCanvasVersionsQuery): Promise<CanvasVersionsPage> {
    const page = await this.readModel.listVersions(
      query.canvasId,
      query.cursor,
      boundedPageLimit(query.limit),
    );
    if (page === null) throw new NotFoundError('Canvas does not exist.');
    return page;
  }
}
