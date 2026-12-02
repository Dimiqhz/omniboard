import { Body, Controller, Get, HttpStatus, Param, Post } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  apiErrorBodySchema,
  createProjectRequestSchema,
  projectSummarySchema,
  projectListResponseSchema,
  projectMembersResponseSchema,
  type CreateProjectRequest,
  type ProjectListResponse,
  type ProjectSummary,
  type ProjectMembersResponse,
} from '@omniboard/contracts';
import { z } from 'zod';
import { CreateProjectCommand } from '../../application/projects/create-project.command.js';
import { ListMyProjectsQuery } from '../../application/projects/list-my-projects.query.js';
import { ListProjectMembersQuery } from '../../application/projects/list-project-members.query.js';
import { CurrentPrincipal, type Principal } from './current-principal.decorator.js';
import { ApiErrors, ApiJsonBody, ApiJsonResult } from './openapi-decorators.js';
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
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Post()
  @ApiOperation({
    summary:
      'Создать проект с первой доской «Основная» и колонками Бэклог, В работе, Ревью, Готово',
  })
  @ApiJsonBody(createProjectRequestSchema)
  @ApiJsonResult(HttpStatus.CREATED, projectSummarySchema)
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'FORBIDDEN: нет права projects:create в организации',
    schema: toOpenApiSchema(apiErrorBodySchema, 'output'),
  })
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.PAYLOAD_TOO_LARGE,
  )
  createProject(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(createProjectRequestSchema)) body: CreateProjectRequest,
  ): Promise<ProjectSummary> {
    return this.commandBus.execute<CreateProjectCommand, ProjectSummary>(
      new CreateProjectCommand(principal.userId, body.organizationId, body.name, body.key),
    );
  }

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
