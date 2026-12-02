import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  canvasPageQuerySchema,
  canvasSchema,
  canvasVersionSchema,
  canvasVersionsPageSchema,
  canvasViewSchema,
  canvasesPageSchema,
  createCanvasRequestSchema,
  saveCanvasVersionRequestSchema,
  type Canvas,
  type CanvasPageQuery,
  type CanvasVersion,
  type CanvasVersionsPage,
  type CanvasView,
  type CanvasesPage,
  type CreateCanvasRequest,
  type SaveCanvasVersionRequest,
} from '@omniboard/contracts';
import { z } from 'zod';
import { CreateCanvasCommand } from '../../application/canvases/create-canvas.command.js';
import { GetCanvasQuery } from '../../application/canvases/get-canvas.query.js';
import { ListCanvasVersionsQuery } from '../../application/canvases/list-canvas-versions.query.js';
import { ListCanvasesQuery } from '../../application/canvases/list-canvases.query.js';
import { RestoreCanvasVersionCommand } from '../../application/canvases/restore-canvas-version.command.js';
import { SaveCanvasVersionCommand } from '../../application/canvases/save-canvas-version.command.js';
import { CurrentPrincipal, type Principal } from './current-principal.decorator.js';
import { ApiErrors, ApiJsonBody, ApiJsonResult } from './openapi-decorators.js';
import { RateLimit, RateLimitGuard } from './rate-limit.guard.js';
import { RequirePermission } from './require-permission.decorator.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const uuidPipe = new ZodValidationPipe(z.uuid());
const pageQueryPipe = new ZodValidationPipe(canvasPageQuerySchema);
const rateLimitedResponse = ApiResponse({
  status: HttpStatus.TOO_MANY_REQUESTS,
  description:
    'RATE_LIMITED: больше копий документа в минуту, чем разрешено одному пользователю; Retry-After в секундах',
});

@ApiTags('canvases')
@UseGuards(RateLimitGuard)
@Controller()
export class CanvasesController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Post('projects/:projectId/canvases')
  @RequirePermission('canvas:update')
  @RateLimit('canvas-write')
  @ApiOperation({ summary: 'Создать схему в проекте' })
  @ApiJsonBody(createCanvasRequestSchema)
  @ApiJsonResult(HttpStatus.CREATED, canvasSchema)
  @rateLimitedResponse
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.PAYLOAD_TOO_LARGE,
  )
  createCanvas(
    @Param('projectId', uuidPipe) projectId: string,
    @Body(new ZodValidationPipe(createCanvasRequestSchema)) body: CreateCanvasRequest,
  ): Promise<Canvas> {
    return this.commandBus.execute<CreateCanvasCommand, Canvas>(
      new CreateCanvasCommand(projectId, body),
    );
  }

  @Get('projects/:projectId/canvases')
  @RequirePermission('canvas:view')
  @ApiOperation({ summary: 'Схемы проекта, страница за страницей' })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiJsonResult(HttpStatus.OK, canvasesPageSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND, HttpStatus.UNPROCESSABLE_ENTITY)
  listCanvases(
    @Param('projectId', uuidPipe) projectId: string,
    @Query(pageQueryPipe) query: CanvasPageQuery,
  ): Promise<CanvasesPage> {
    return this.queryBus.execute<ListCanvasesQuery, CanvasesPage>(
      new ListCanvasesQuery(projectId, query.cursor, query.limit),
    );
  }

  @Get('canvases/:canvasId')
  @RequirePermission('canvas:view')
  @ApiOperation({ summary: 'Схема с документом и ревизией' })
  @ApiJsonResult(HttpStatus.OK, canvasViewSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND)
  getCanvas(@Param('canvasId', uuidPipe) canvasId: string): Promise<CanvasView> {
    return this.queryBus.execute<GetCanvasQuery, CanvasView>(new GetCanvasQuery(canvasId));
  }

  @Post('canvases/:canvasId/versions')
  @RequirePermission('canvas:update')
  @RateLimit('canvas-write')
  @ApiOperation({ summary: 'Сохранить версию: снимок документа и ревизии' })
  @ApiJsonBody(saveCanvasVersionRequestSchema)
  @ApiJsonResult(HttpStatus.CREATED, canvasVersionSchema)
  @rateLimitedResponse
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  saveVersion(
    @Param('canvasId', uuidPipe) canvasId: string,
    @Body(new ZodValidationPipe(saveCanvasVersionRequestSchema)) body: SaveCanvasVersionRequest,
    @CurrentPrincipal() principal: Principal,
  ): Promise<CanvasVersion> {
    return this.commandBus.execute<SaveCanvasVersionCommand, CanvasVersion>(
      new SaveCanvasVersionCommand(canvasId, body, principal.userId),
    );
  }

  @Get('canvases/:canvasId/versions')
  @RequirePermission('canvas:view')
  @ApiOperation({ summary: 'Версии схемы, новые первыми, страница за страницей' })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiJsonResult(HttpStatus.OK, canvasVersionsPageSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND, HttpStatus.UNPROCESSABLE_ENTITY)
  listVersions(
    @Param('canvasId', uuidPipe) canvasId: string,
    @Query(pageQueryPipe) query: CanvasPageQuery,
  ): Promise<CanvasVersionsPage> {
    return this.queryBus.execute<ListCanvasVersionsQuery, CanvasVersionsPage>(
      new ListCanvasVersionsQuery(canvasId, query.cursor, query.limit),
    );
  }

  @Post('canvases/:canvasId/versions/:versionId/restore')
  @RequirePermission('canvas:update')
  @RateLimit('canvas-write')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Откатить схему к версии; прежнее состояние сохраняется как версия' })
  @ApiJsonResult(HttpStatus.OK, canvasViewSchema)
  @rateLimitedResponse
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  restoreVersion(
    @Param('canvasId', uuidPipe) canvasId: string,
    @Param('versionId', uuidPipe) versionId: string,
    @CurrentPrincipal() principal: Principal,
  ): Promise<CanvasView> {
    return this.commandBus.execute<RestoreCanvasVersionCommand, CanvasView>(
      new RestoreCanvasVersionCommand(canvasId, versionId, principal.userId),
    );
  }
}
