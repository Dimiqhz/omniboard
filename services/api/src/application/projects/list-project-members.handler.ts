import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { ProjectMembersResponse } from '@omniboard/contracts';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { AuthorizeAction } from '../authorization/authorize-action.js';
import { PROJECT_READ_MODEL, type ProjectReadModel } from './project-read-model.port.js';
import { ListProjectMembersQuery } from './list-project-members.query.js';

/**
 * Organization members may read who else belongs to it. A project of another organization and a
 * nonexistent one both answer "not found"; the decision is made by `AuthorizeAction`.
 */
@QueryHandler(ListProjectMembersQuery)
export class ListProjectMembersHandler implements IQueryHandler<
  ListProjectMembersQuery,
  ProjectMembersResponse
> {
  constructor(
    private readonly authorize: AuthorizeAction,
    @Inject(PROJECT_READ_MODEL) private readonly projects: ProjectReadModel,
  ) {}

  async execute(query: ListProjectMembersQuery): Promise<ProjectMembersResponse> {
    await this.assertCanSeeProject(query);
    return { items: [...(await this.projects.listMembers(query.projectId))] };
  }

  private async assertCanSeeProject(query: ListProjectMembersQuery): Promise<void> {
    try {
      await this.authorize.execute(
        query.principalId,
        { kind: 'project', id: query.projectId },
        'board:view',
      );
    } catch (error) {
      if (error instanceof ForbiddenError) throw new NotFoundError('Project does not exist.');
      throw error;
    }
  }
}
