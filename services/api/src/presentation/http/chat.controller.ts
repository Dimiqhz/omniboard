import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  apiErrorBodySchema,
  channelListResponseSchema,
  channelSummarySchema,
  chatHistoryQuerySchema,
  chatMessagesPageSchema,
  createChannelRequestSchema,
  markChannelReadRequestSchema,
  markChannelReadResponseSchema,
  openDirectChannelRequestSchema,
  type ChannelListResponse,
  type ChannelSummary,
  type ChatHistoryQuery,
  type ChatMessagesPage,
  type CreateChannelRequest,
  type MarkChannelReadRequest,
  type MarkChannelReadResponse,
  type OpenDirectChannelRequest,
} from '@omniboard/contracts';
import { z } from 'zod';
import { CreateChannelCommand } from '../../application/chat/create-channel.command.js';
import { GetChatHistoryQuery } from '../../application/chat/get-chat-history.query.js';
import { ListDirectChannelsQuery } from '../../application/chat/list-direct-channels.query.js';
import { ListProjectChannelsQuery } from '../../application/chat/list-project-channels.query.js';
import { MarkChannelReadCommand } from '../../application/chat/mark-channel-read.command.js';
import { OpenDirectChannelCommand } from '../../application/chat/open-direct-channel.command.js';
import { CurrentPrincipal, type Principal } from './current-principal.decorator.js';
import { ApiErrors, ApiJsonBody, ApiJsonResult } from './openapi-decorators.js';
import { toOpenApiSchema } from './openapi-schema.js';
import { RequirePermission } from './require-permission.decorator.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const uuidPipe = new ZodValidationPipe(z.uuid());

/**
 * Channels and their history. Routes with a project or channel in the path use `@RequirePermission`
 * (a direct channel is open to its two people only); `channels/direct` routes are scoped by the
 * caller's id or authorized in the handler. Messages are sent via the Socket.IO `chat.send` intent.
 */
@ApiTags('chat')
@ApiBearerAuth()
@ApiResponse({
  status: HttpStatus.UNAUTHORIZED,
  description: 'INVALID_SESSION: access JWT нет, он просрочен или недействителен',
  schema: toOpenApiSchema(apiErrorBodySchema, 'output'),
})
@Controller()
export class ChatController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Get('projects/:projectId/channels')
  @RequirePermission('chat:read')
  @ApiOperation({
    summary: 'Каналы проекта: непрочитанные сообщения и упоминания текущего пользователя',
  })
  @ApiJsonResult(HttpStatus.OK, channelListResponseSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST)
  listProjectChannels(
    @CurrentPrincipal() principal: Principal,
    @Param('projectId', uuidPipe) projectId: string,
  ): Promise<ChannelListResponse> {
    return this.queryBus.execute<ListProjectChannelsQuery, ChannelListResponse>(
      new ListProjectChannelsQuery(principal.userId, projectId),
    );
  }

  @Post('projects/:projectId/channels')
  @RequirePermission('channel:manage')
  @ApiOperation({ summary: 'Создать канал проекта' })
  @ApiJsonBody(createChannelRequestSchema)
  @ApiJsonResult(HttpStatus.CREATED, channelSummarySchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  createChannel(
    @Param('projectId', uuidPipe) projectId: string,
    @Body(new ZodValidationPipe(createChannelRequestSchema)) body: CreateChannelRequest,
  ): Promise<ChannelSummary> {
    return this.commandBus.execute<CreateChannelCommand, ChannelSummary>(
      new CreateChannelCommand(projectId, body),
    );
  }

  @Get('channels/direct')
  @ApiOperation({ summary: 'Личные каналы текущего пользователя' })
  @ApiJsonResult(HttpStatus.OK, channelListResponseSchema)
  listDirectChannels(@CurrentPrincipal() principal: Principal): Promise<ChannelListResponse> {
    return this.queryBus.execute<ListDirectChannelsQuery, ChannelListResponse>(
      new ListDirectChannelsQuery(principal.userId),
    );
  }

  @Post('channels/direct')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Открыть личный канал с коллегой; для той же пары возвращается тот же канал',
  })
  @ApiJsonBody(openDirectChannelRequestSchema)
  @ApiJsonResult(HttpStatus.OK, channelSummarySchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  openDirectChannel(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(openDirectChannelRequestSchema)) body: OpenDirectChannelRequest,
  ): Promise<ChannelSummary> {
    return this.commandBus.execute<OpenDirectChannelCommand, ChannelSummary>(
      new OpenDirectChannelCommand(principal.userId, body.userId),
    );
  }

  @Get('channels/:channelId/messages')
  @RequirePermission('chat:read')
  @ApiOperation({ summary: 'История канала: страница сообщений по возрастанию seq' })
  @ApiJsonResult(HttpStatus.OK, chatMessagesPageSchema)
  @ApiErrors(HttpStatus.BAD_REQUEST)
  getHistory(
    @Param('channelId', uuidPipe) channelId: string,
    @Query(new ZodValidationPipe(chatHistoryQuerySchema)) query: ChatHistoryQuery,
  ): Promise<ChatMessagesPage> {
    return this.queryBus.execute<GetChatHistoryQuery, ChatMessagesPage>(
      new GetChatHistoryQuery(channelId, query),
    );
  }

  @Post('channels/:channelId/read')
  @RequirePermission('chat:read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Отметить канал прочитанным до seq: позиция только растёт' })
  @ApiJsonBody(markChannelReadRequestSchema)
  @ApiJsonResult(HttpStatus.OK, markChannelReadResponseSchema)
  @ApiErrors(
    HttpStatus.BAD_REQUEST,
    HttpStatus.NOT_FOUND,
    HttpStatus.PAYLOAD_TOO_LARGE,
    HttpStatus.UNPROCESSABLE_ENTITY,
  )
  markRead(
    @CurrentPrincipal() principal: Principal,
    @Param('channelId', uuidPipe) channelId: string,
    @Body(new ZodValidationPipe(markChannelReadRequestSchema)) body: MarkChannelReadRequest,
  ): Promise<MarkChannelReadResponse> {
    return this.commandBus.execute<MarkChannelReadCommand, MarkChannelReadResponse>(
      new MarkChannelReadCommand(principal.userId, channelId, body.seq),
    );
  }
}
