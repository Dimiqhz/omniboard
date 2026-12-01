import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { ProjectListResponse } from '@omniboard/contracts';
import { PROJECT_READ_MODEL, type ProjectReadModel } from './project-read-model.port.js';
import { ListMyProjectsQuery } from './list-my-projects.query.js';

/** Scoped by the principal's own memberships, so no resource permission is required. */
@QueryHandler(ListMyProjectsQuery)
export class ListMyProjectsHandler implements IQueryHandler<
  ListMyProjectsQuery,
  ProjectListResponse
> {
  constructor(@Inject(PROJECT_READ_MODEL) private readonly projects: ProjectReadModel) {}

  async execute(query: ListMyProjectsQuery): Promise<ProjectListResponse> {
    return { items: [...(await this.projects.listForUser(query.principalId))] };
  }
}
