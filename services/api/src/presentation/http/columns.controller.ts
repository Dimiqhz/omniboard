import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  columnSchema,
  createColumnRequestSchema,
  updateColumnRequestSchema,
  type Column,
  type CreateColumnRequest,
  type UpdateColumnRequest,
} from '@omniboard/contracts';
import { z } from 'zod';
import { CreateColumnCommand } from '../../application/columns/create-column.command.js';
import { DeleteColumnCommand } from '../../application/columns/delete-column.command.js';
import { UpdateColumnCommand } from '../../application/columns/update-column.command.js';
import { ApiErrors, ApiJsonBody, ApiJsonResult } from './openapi-decorators.js';
import { RequirePermission } from './require-permission.decorator.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const uuidPipe = new ZodValidationPipe(z.uuid());

/**
 * Columns are addressed only through their board; a column of another board is "not found".
 * Creating needs `board:create`, changing `board:update`, archiving `board:delete`.
 */
@ApiTags('columns')
@Controller('boards/:boardId/columns')
export class ColumnsController {
  constructor(private readonly commandBus: CommandBus) {}

  @Post()
  @RequirePermission('board:create')
  @ApiOperation({ summary: 'Создать колонку' })
  @ApiJsonBody(createColumnRequestSchema)
  @ApiJsonResult(HttpStatus.CREATED, columnSchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  createColumn(
    @Param('boardId', uuidPipe) boardId: string,
    @Body(new ZodValidationPipe(createColumnRequestSchema)) body: CreateColumnRequest,
  ): Promise<Column> {
    return this.commandBus.execute<CreateColumnCommand, Column>(
      new CreateColumnCommand(boardId, body.name, body.wipLimit, body.afterColumnId),
    );
  }

  @Patch(':columnId')
  @RequirePermission('board:update')
  @ApiOperation({ summary: 'Изменить название или WIP-лимит колонки' })
  @ApiJsonBody(updateColumnRequestSchema)
  @ApiJsonResult(HttpStatus.OK, columnSchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  updateColumn(
    @Param('boardId', uuidPipe) boardId: string,
    @Param('columnId', uuidPipe) columnId: string,
    @Body(new ZodValidationPipe(updateColumnRequestSchema)) body: UpdateColumnRequest,
  ): Promise<Column> {
    return this.commandBus.execute<UpdateColumnCommand, Column>(
      new UpdateColumnCommand(boardId, columnId, body),
    );
  }

  @Delete(':columnId')
  @RequirePermission('board:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Архивировать пустую колонку' })
  @ApiNoContentResponse({ description: 'Колонка заархивирована' })
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  async deleteColumn(
    @Param('boardId', uuidPipe) boardId: string,
    @Param('columnId', uuidPipe) columnId: string,
  ): Promise<void> {
    await this.commandBus.execute<DeleteColumnCommand, undefined>(
      new DeleteColumnCommand(boardId, columnId),
    );
  }
}
