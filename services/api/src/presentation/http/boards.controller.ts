import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  boardSchema,
  boardViewSchema,
  createBoardRequestSchema,
  updateBoardRequestSchema,
  type Board,
  type BoardView,
  type CreateBoardRequest,
  type UpdateBoardRequest,
} from '@omniboard/contracts';
import { z } from 'zod';
import { CreateBoardCommand } from '../../application/boards/create-board.command.js';
import { DeleteBoardCommand } from '../../application/boards/delete-board.command.js';
import { GetBoardQuery } from '../../application/boards/get-board.query.js';
import { RenameBoardCommand } from '../../application/boards/rename-board.command.js';
import { ApiErrors, ApiJsonBody, ApiJsonResult } from './openapi-decorators.js';
import { RequirePermission } from './require-permission.decorator.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const uuidPipe = new ZodValidationPipe(z.uuid());

/**
 * Boards of a project. Creating needs `board:create`, renaming `board:update`, archiving
 * `board:delete`, reading `board:view`.
 */
@ApiTags('boards')
@Controller()
export class BoardsController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Post('projects/:projectId/boards')
  @RequirePermission('board:create')
  @ApiOperation({ summary: 'Создать доску в проекте' })
  @ApiJsonBody(createBoardRequestSchema)
  @ApiJsonResult(HttpStatus.CREATED, boardSchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.PAYLOAD_TOO_LARGE,
  )
  createBoard(
    @Param('projectId', uuidPipe) projectId: string,
    @Body(new ZodValidationPipe(createBoardRequestSchema)) body: CreateBoardRequest,
  ): Promise<Board> {
    return this.commandBus.execute<CreateBoardCommand, Board>(
      new CreateBoardCommand(projectId, body.name),
    );
  }

  @Get('boards/:boardId')
  @RequirePermission('board:view')
  @ApiOperation({ summary: 'Получить доску с колонками и карточками' })
  @ApiJsonResult(HttpStatus.OK, boardViewSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND)
  getBoard(@Param('boardId', uuidPipe) boardId: string): Promise<BoardView> {
    return this.queryBus.execute<GetBoardQuery, BoardView>(new GetBoardQuery(boardId));
  }

  @Patch('boards/:boardId')
  @RequirePermission('board:update')
  @ApiOperation({ summary: 'Переименовать доску' })
  @ApiJsonBody(updateBoardRequestSchema)
  @ApiJsonResult(HttpStatus.OK, boardSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND, HttpStatus.PAYLOAD_TOO_LARGE)
  renameBoard(
    @Param('boardId', uuidPipe) boardId: string,
    @Body(new ZodValidationPipe(updateBoardRequestSchema)) body: UpdateBoardRequest,
  ): Promise<Board> {
    return this.commandBus.execute<RenameBoardCommand, Board>(
      new RenameBoardCommand(boardId, body.name),
    );
  }

  @Delete('boards/:boardId')
  @RequirePermission('board:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Архивировать доску' })
  @ApiNoContentResponse({ description: 'Доска заархивирована' })
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND)
  async deleteBoard(@Param('boardId', uuidPipe) boardId: string): Promise<void> {
    await this.commandBus.execute<DeleteBoardCommand, undefined>(new DeleteBoardCommand(boardId));
  }
}
