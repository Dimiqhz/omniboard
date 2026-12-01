import { Controller, Get, HttpStatus, Param } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  apiErrorBodySchema,
  projectListResponseSchema,
  projectMembersResponseSchema,
  type ProjectListResponse,
  type ProjectMembersResponse,
} from '@omniboard/contracts';
import { z } from 'zod';
import { ListMyProjectsQuery } from '../../application/projects/list-my-projects.query.js';
import { ListProjectMembersQuery } from '../../application/projects/list-project-members.query.js';
import { CurrentPrincipal, type Principal } from './current-principal.decorator.js';
import { ApiErrors, ApiJsonResult } from './openapi-decorators.js';
import { toOpenApiSchema } from './openapi-schema.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

/**
 * The caller's projects, assignable members and project creation. No route uses
 * `@RequirePermission`: the list is scoped by memberships, the members query answers 404 for
 * invisible projects, and creation checks `projects:create` via `AuthorizeAction`. All require an
 * access token.
 */
@ApiTags('projects')
@ApiBearerAuth()
@ApiResponse({
  status: HttpStatus.UNAUTHORIZED,
  description: 'INVALID_SESSION: access JWT нет, он просрочен или недействителен',
  schema: toOpenApiSchema(apiErrorBodySchema, 'output'),
})
@Controller('projects')
export class ProjectsController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get()
  @ApiOperation({ summary: 'Проекты организаций текущего пользователя с их досками' })
  @ApiJsonResult(HttpStatus.OK, projectListResponseSchema)
  listMyProjects(@CurrentPrincipal() principal: Principal): Promise<ProjectListResponse> {
    return this.queryBus.execute<ListMyProjectsQuery, ProjectListResponse>(
      new ListMyProjectsQuery(principal.userId),
    );
  }

  @Get(':projectId/members')
  @ApiOperation({ summary: 'Участники организации проекта: id, имя и роль, без email' })
  @ApiJsonResult(HttpStatus.OK, projectMembersResponseSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND)
  listProjectMembers(
    @CurrentPrincipal() principal: Principal,
    @Param('projectId', new ZodValidationPipe(z.uuid())) projectId: string,
  ): Promise<ProjectMembersResponse> {
    return this.queryBus.execute<ListProjectMembersQuery, ProjectMembersResponse>(
      new ListProjectMembersQuery(principal.userId, projectId),
    );
  }
}
