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
  Query,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiNoContentResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  cardEventsPageSchema,
  cardHistoryQuerySchema,
  cardSchema,
  createCardRequestSchema,
  moveCardRequestSchema,
  updateCardRequestSchema,
  type Card,
  type CardEventsPage,
  type CardHistoryQuery,
  type CreateCardRequest,
  type MoveCardRequest,
  type UpdateCardRequest,
} from '@omniboard/contracts';
import { z } from 'zod';
import { CreateCardCommand } from '../../application/cards/create-card.command.js';
import { DeleteCardCommand } from '../../application/cards/delete-card.command.js';
import { GetCardHistoryQuery } from '../../application/cards/get-card-history.query.js';
import { GetCardQuery } from '../../application/cards/get-card.query.js';
import { MoveCardCommand } from '../../application/cards/move-card.command.js';
import { UpdateCardCommand } from '../../application/cards/update-card.command.js';
import { CurrentPrincipal, type Principal } from './current-principal.decorator.js';
import { ApiErrors, ApiJsonBody, ApiJsonResult } from './openapi-decorators.js';
import { RequirePermission } from './require-permission.decorator.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const uuidPipe = new ZodValidationPipe(z.uuid());

/**
 * Cards are addressed only through their board; a card of another board is "not found". Writes need
 * `board:update`, reads `board:view`.
 */
@ApiTags('cards')
@Controller('boards/:boardId/cards')
export class CardsController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Post()
  @RequirePermission('board:update')
  @ApiOperation({ summary: 'Создать карточку' })
  @ApiJsonBody(createCardRequestSchema)
  @ApiJsonResult(HttpStatus.CREATED, cardSchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  createCard(
    @Param('boardId', uuidPipe) boardId: string,
    @Body(new ZodValidationPipe(createCardRequestSchema)) body: CreateCardRequest,
    @CurrentPrincipal() principal: Principal,
  ): Promise<Card> {
    return this.commandBus.execute<CreateCardCommand, Card>(
      new CreateCardCommand(boardId, body, principal.userId),
    );
  }

  @Get(':cardId')
  @RequirePermission('board:view')
  @ApiOperation({ summary: 'Получить карточку' })
  @ApiJsonResult(HttpStatus.OK, cardSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND)
  getCard(
    @Param('boardId', uuidPipe) boardId: string,
    @Param('cardId', uuidPipe) cardId: string,
  ): Promise<Card> {
    return this.queryBus.execute<GetCardQuery, Card>(new GetCardQuery(boardId, cardId));
  }

  @Patch(':cardId')
  @RequirePermission('board:update')
  @ApiOperation({ summary: 'Изменить поля карточки' })
  @ApiJsonBody(updateCardRequestSchema)
  @ApiJsonResult(HttpStatus.OK, cardSchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  updateCard(
    @Param('boardId', uuidPipe) boardId: string,
    @Param('cardId', uuidPipe) cardId: string,
    @Body(new ZodValidationPipe(updateCardRequestSchema)) body: UpdateCardRequest,
    @CurrentPrincipal() principal: Principal,
  ): Promise<Card> {
    return this.commandBus.execute<UpdateCardCommand, Card>(
      new UpdateCardCommand(boardId, cardId, body, principal.userId),
    );
  }

  @Delete(':cardId')
  @RequirePermission('board:update')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Архивировать карточку' })
  @ApiNoContentResponse({ description: 'Карточка заархивирована' })
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND)
  async deleteCard(
    @Param('boardId', uuidPipe) boardId: string,
    @Param('cardId', uuidPipe) cardId: string,
  ): Promise<void> {
    await this.commandBus.execute<DeleteCardCommand, undefined>(
      new DeleteCardCommand(boardId, cardId),
    );
  }

  @Post(':cardId/move')
  @RequirePermission('board:update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Переместить карточку в колонку и позицию' })
  @ApiJsonBody(moveCardRequestSchema)
  @ApiJsonResult(HttpStatus.OK, cardSchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  moveCard(
    @Param('boardId', uuidPipe) boardId: string,
    @Param('cardId', uuidPipe) cardId: string,
    @Body(new ZodValidationPipe(moveCardRequestSchema)) body: MoveCardRequest,
    @CurrentPrincipal() principal: Principal,
  ): Promise<Card> {
    return this.commandBus.execute<MoveCardCommand, Card>(
      new MoveCardCommand(boardId, cardId, body, principal.userId),
    );
  }

  @Get(':cardId/events')
  @RequirePermission('board:view')
  @ApiOperation({ summary: 'История карточки, страница за страницей' })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiJsonResult(HttpStatus.OK, cardEventsPageSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST, HttpStatus.NOT_FOUND)
  getCardHistory(
    @Param('boardId', uuidPipe) boardId: string,
    @Param('cardId', uuidPipe) cardId: string,
    @Query(new ZodValidationPipe(cardHistoryQuerySchema)) query: CardHistoryQuery,
  ): Promise<CardEventsPage> {
    return this.queryBus.execute<GetCardHistoryQuery, CardEventsPage>(
      new GetCardHistoryQuery(boardId, cardId, query.cursor, query.limit),
    );
  }
}
