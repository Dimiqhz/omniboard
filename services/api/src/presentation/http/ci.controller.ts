import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Put } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  apiErrorBodySchema,
  ciConnectionSchema,
  pipelinesResponseSchema,
  putCiConnectionRequestSchema,
  type CiConnection,
  type PipelinesResponse,
  type PutCiConnectionRequest,
} from '@omniboard/contracts';
import { z } from 'zod';
import { DeleteCiConnectionCommand } from '../../application/ci/delete-ci-connection.command.js';
import { GetCiConnectionQuery } from '../../application/ci/get-ci-connection.query.js';
import { ListPipelinesQuery } from '../../application/ci/list-pipelines.query.js';
import { PutCiConnectionCommand } from '../../application/ci/put-ci-connection.command.js';
import { ApiErrors, ApiJsonBody, ApiJsonResult } from './openapi-decorators.js';
import { toOpenApiSchema } from './openapi-schema.js';
import { RequirePermission } from './require-permission.decorator.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const uuidPipe = new ZodValidationPipe(z.uuid());

/**
 * A project's CI repository and latest pipeline runs: reading needs `ci:view`, connecting
 * `ci:update`, disconnecting `ci:delete`. `PermissionGuard` scopes access by `:projectId`, and
 * provider tokens come only from the API environment.
 */
@ApiTags('ci')
@Controller('projects/:projectId')
export class CiController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Get('ci-connection')
  @RequirePermission('ci:view')
  @ApiOperation({ summary: 'Репозиторий CI, подключённый к проекту' })
  @ApiJsonResult(HttpStatus.OK, ciConnectionSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND)
  getConnection(@Param('projectId', uuidPipe) projectId: string): Promise<CiConnection> {
    return this.queryBus.execute<GetCiConnectionQuery, CiConnection>(
      new GetCiConnectionQuery(projectId),
    );
  }

  @Put('ci-connection')
  @RequirePermission('ci:update')
  @ApiOperation({ summary: 'Подключить репозиторий к проекту или заменить подключённый' })
  @ApiJsonBody(putCiConnectionRequestSchema)
  @ApiJsonResult(HttpStatus.OK, ciConnectionSchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.UNPROCESSABLE_ENTITY,
    HttpStatus.PAYLOAD_TOO_LARGE,
  )
  putConnection(
    @Param('projectId', uuidPipe) projectId: string,
    @Body(new ZodValidationPipe(putCiConnectionRequestSchema)) body: PutCiConnectionRequest,
  ): Promise<CiConnection> {
    return this.commandBus.execute<PutCiConnectionCommand, CiConnection>(
      new PutCiConnectionCommand(projectId, body),
    );
  }

  @Delete('ci-connection')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('ci:delete')
  @ApiOperation({ summary: 'Отключить репозиторий от проекта' })
  @ApiResponse({ status: HttpStatus.NO_CONTENT, description: 'Отключено' })
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND)
  async deleteConnection(@Param('projectId', uuidPipe) projectId: string): Promise<void> {
    await this.commandBus.execute(new DeleteCiConnectionCommand(projectId));
  }

  @Get('pipelines')
  @RequirePermission('ci:view')
  @ApiOperation({
    summary:
      'Последние до 20 прогонов CI с карточками, ключи которых есть в ветке или сообщении коммита',
  })
  @ApiJsonResult(HttpStatus.OK, pipelinesResponseSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND)
  @ApiResponse({
    status: HttpStatus.BAD_GATEWAY,
    description: 'CI_PROVIDER_UNAVAILABLE: провайдер не ответил или ответил неожиданно',
    schema: toOpenApiSchema(apiErrorBodySchema, 'output'),
  })
  listPipelines(@Param('projectId', uuidPipe) projectId: string): Promise<PipelinesResponse> {
    return this.queryBus.execute<ListPipelinesQuery, PipelinesResponse>(
      new ListPipelinesQuery(projectId),
    );
  }
}
