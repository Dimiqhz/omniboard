import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { CanvasesPage } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CANVAS_READ_MODEL, type CanvasReadModel } from '../canvas-read-model.port.js';
import { boundedPageLimit } from './canvas-page-limit.js';
import { ListCanvasesQuery } from './list-canvases.query.js';

@QueryHandler(ListCanvasesQuery)
export class ListCanvasesHandler implements IQueryHandler<ListCanvasesQuery, CanvasesPage> {
  constructor(@Inject(CANVAS_READ_MODEL) private readonly readModel: CanvasReadModel) {}

  async execute(query: ListCanvasesQuery): Promise<CanvasesPage> {
    const page = await this.readModel.listCanvases(
      query.projectId,
      query.cursor,
      boundedPageLimit(query.limit),
    );
    if (page === null) throw new NotFoundError('Project does not exist.');
    return page;
  }
}
